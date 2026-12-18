<?php

namespace App\Actions\Users;

use App\Actions\Teams\TeamAdministratorGuard;
use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SessionInvalidation;
use DomainException;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Session;

final readonly class ChangeUserStatus
{
    public function __construct(private AuditLogWriter $audit, private TeamAdministratorGuard $teamAdministrators) {}

    public function handle(string $actorId, string $targetId, bool $disabled, int $statusRevision, string $requestId, string $reason, string $detail): User
    {
        $connection = (new User)->getConnection();

        $memberships = $disabled && config('permission.teams') === true
            ? $connection->table('team_memberships')->where('user_id', $targetId)
            : null;
        // Discover outside the write transaction so the actor's permission read does not reuse a stale snapshot.
        $teamIds = $memberships?->pluck('team_id')->map(fn ($id): string => (string) $id)->all() ?? [];

        return $connection->transaction(function () use ($connection, $actorId, $targetId, $disabled, $statusRevision, $requestId, $reason, $detail, $memberships, $teamIds): User {
            // Team writers take team locks before changing users or grants. Use a single stable order.
            $teams = $teamIds === [] ? collect() : Team::query()->whereKey($teamIds)
                ->orderBy('id')->lockForUpdate()->get();

            $accounts = User::query()->whereKey([$actorId, $targetId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            abort_unless($actor?->can(PermissionCatalog::CHANGE_MEMBER_STATUS), 403);

            $target = $accounts->get($targetId);
            abort_if($target === null, 404);
            abort_if($targetId === $actorId || $target->is_admin || app(PortalPermissions::class)->hasPlatformRole($target), 409);
            abort_if(! $disabled && $target->requires_setup, 409, __('invitations.setup_required'));

            abort_unless(
                config('session.driver') === 'database'
                && (config('session.connection') ?? config('database.default')) === $connection->getName()
                && Session::getHandler() instanceof DatabaseSessionHandler,
                503,
            );

            abort_unless($target->status_revision === $statusRevision, 409);
            $previous = $target->is_disabled;
            if ($previous === $disabled) {
                return $target;
            }

            if ($memberships !== null && ! $target->requires_setup) {
                $currentIds = $memberships->lockForUpdate()->pluck('team_id')->map(fn ($id): string => (string) $id)->all();
                abort_if(array_diff($currentIds, $teamIds) !== [], 409, 'Team membership changed. Retry the account change.');

                try {
                    foreach ($teams as $team) {
                        if ($team->archived_at === null && in_array($team->id, $currentIds, true)
                            && $this->teamAdministrators->hasSystemAdminRole($team, $targetId)) {
                            $this->teamAdministrators->requireReplacement($team, $targetId);
                        }
                    }
                } catch (DomainException $error) {
                    abort(409, $error->getMessage());
                }
            }

            $target->is_disabled = $disabled;
            $target->status_revision++;
            $target->setRememberToken(null);
            abort_unless($target->save(), 500);

            SessionInvalidation::delete($connection->table(config('session.table'))->where('user_id', $target->id));

            $this->audit->record($connection, $actor->id, $target->id, 'user_status_changed', 'User status changed', [
                'old' => ['is_disabled' => $previous],
                'attributes' => ['is_disabled' => $disabled],
            ], ['request_id' => $requestId, 'reason' => $reason, 'reason_detail' => $detail]);

            return $target;
        }, attempts: 3);
    }
}
