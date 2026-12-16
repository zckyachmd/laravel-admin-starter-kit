<?php

namespace App\Actions\Users;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Session;

final readonly class ChangeUserStatus
{
    public function __construct(private AuditLogWriter $audit) {}

    public function handle(int $actorId, int $targetId, bool $disabled, string $requestId): User
    {
        $connection = (new User)->getConnection();

        return $connection->transaction(function () use ($connection, $actorId, $targetId, $disabled, $requestId): User {
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_unless($actor?->can(PermissionCatalog::CHANGE_MEMBER_STATUS), 403);

            $target = User::query()->lockForUpdate()->findOrFail($targetId);
            abort_if($target->is_admin, 409);
            abort_if(! $disabled && $target->requires_setup, 409, __('invitations.setup_required'));

            abort_unless(
                config('session.driver') === 'database'
                && (config('session.connection') ?? config('database.default')) === $connection->getName()
                && Session::getHandler() instanceof DatabaseSessionHandler,
                503,
            );

            $previous = $target->is_disabled;
            if ($previous === $disabled) {
                return $target;
            }

            $target->is_disabled = $disabled;
            $target->setRememberToken(null);
            abort_unless($target->save(), 500);

            $connection->table(config('session.table'))->where('user_id', $target->id)->delete();

            $this->audit->record($connection, $actor->id, $target->id, 'user_status_changed', 'User status changed', [
                'old' => ['is_disabled' => $previous],
                'attributes' => ['is_disabled' => $disabled],
            ], ['request_id' => $requestId]);

            return $target;
        }, attempts: 3);
    }
}
