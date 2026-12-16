<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;
use Spatie\Permission\Models\Role;

final readonly class AddTeamMember
{
    public function __construct(
        private TeamPermissions $permissions,
        private SensitiveActionProof $proof,
        private AuditLogWriter $audit,
    ) {}

    public function availableFor(User $actor, int $teamId): bool
    {
        return $this->allowed($actor, $teamId) && InstanceSettings::values()['team_direct_add'] === true;
    }

    private function allowed(User $actor, int $teamId): bool
    {
        return config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true
            && config('auth.access.team_member_admission_allowed') === true && $actor->email_verified_at !== null
            && $this->permissions->allows($actor, $teamId, PermissionCatalog::INVITE_MEMBER) && $this->isSystemAdmin($actor, $teamId);
    }

    public function execute(
        int $teamId,
        int $actorId,
        #[SensitiveParameter] string $email,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
        string $requestId,
    ): void {
        abort_unless(config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true
            && config('auth.access.team_member_admission_allowed') === true, 404);

        DB::transaction(function () use ($teamId, $actorId, $email, $password, $code, $requestId): void {
            Team::query()->active()->lockForUpdate()->findOrFail($teamId);
            $email = strtolower(trim($email));
            $candidates = User::query()->whereRaw('LOWER(email) = ?', [$email])->limit(2)->pluck('id');
            $recipientId = $candidates->count() === 1 ? (int) $candidates->first() : 0;
            $accounts = User::query()->whereKey([$actorId, $recipientId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            abort_unless($actor instanceof User && $this->allowed($actor, $teamId), 403);
            abort_unless((InstanceSettings::lockValues(['team_direct_add'])['team_direct_add'] ?? false) === true, 403);

            $this->proof->verify($actor, $password, $code);
            $recipient = $accounts->get($recipientId);
            abort_unless($recipient instanceof User && ! $recipient->is_disabled && ! $recipient->requires_setup
                && $recipient->email_verified_at !== null && strtolower($recipient->email) === $email, 404);
            if (self::attach($teamId, $recipient)) {
                $this->audit->record(DB::connection(), $actorId, $recipientId, 'team_member_added', 'Team member added',
                    properties: ['request_id' => $requestId], teamId: $teamId);
            }
        }, attempts: 3);
    }

    /** Call only with the team and account rows locked in the business transaction. */
    public static function attach(int $teamId, User $recipient): bool
    {
        $membership = ['team_id' => $teamId, 'user_id' => $recipient->id];
        if (DB::table('team_memberships')->where($membership)->exists()) {
            return false;
        }

        // Never reactivate a detached role or direct permission when adding membership.
        $scope = [
            config('permission.column_names.team_foreign_key') => $teamId,
            config('permission.column_names.model_morph_key') => $recipient->id,
            'model_type' => $recipient->getMorphClass(),
        ];
        abort_if(DB::table(config('permission.table_names.model_has_roles'))->where($scope)->exists()
            || DB::table(config('permission.table_names.model_has_permissions'))->where($scope)->exists(), 409);

        DB::table('team_memberships')->insert($membership);

        return true;
    }

    private function isSystemAdmin(User $actor, int $teamId): bool
    {
        $teamKey = (string) config('permission.column_names.team_foreign_key');
        $role = Role::query()->where($teamKey, $teamId)->where('name', 'admin')->where('guard_name', 'web')->first();
        if ($role === null || array_diff(PermissionCatalog::configured()['roles']['admin'],
            $role->permissions()->where('guard_name', 'web')->pluck('name')->all()) !== []) {
            return false;
        }

        return DB::table(config('permission.table_names.model_has_roles'))->where([
            $teamKey => $teamId,
            config('permission.column_names.model_morph_key') => $actor->id,
            config('permission.column_names.role_pivot_key') ?? 'role_id' => $role->id,
            'model_type' => $actor->getMorphClass(),
        ])->exists();
    }
}
