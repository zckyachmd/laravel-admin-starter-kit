<?php

namespace App\Actions\Teams;

use App\Models\PortalTeam;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class RemoveTeamMember
{
    /**
     * Internal mutation. A future entry point must authorize the actor and audit the write.
     * All membership, role and lifecycle writers must lock the same team row first.
     */
    public function execute(int $teamId, int $userId): bool
    {
        if (config('permission.teams') !== true) {
            throw new DomainException('Team membership management is not enabled.');
        }

        return DB::transaction(function () use ($teamId, $userId): bool {
            $team = PortalTeam::query()->active()->whereKey($teamId)->lockForUpdate()->first();
            if ($team === null) {
                throw new DomainException('An active team is required.');
            }

            $state = InstallationState::read();
            $ready = $state?->permission_teams === true && $state->permission_catalog_ready_at !== null;
            if (! $ready) {
                throw new DomainException('Team membership storage is not ready.');
            }

            $membership = DB::table('portal_team_memberships')->where('portal_team_id', $teamId)
                ->where('user_id', $userId);
            if (! $membership->exists()) {
                return false;
            }

            $tables = config('permission.table_names');
            $columns = config('permission.column_names');
            $scope = [$columns['team_foreign_key'] => $teamId];
            $role = Role::query()->where($scope)->where('guard_name', 'web')->where('name', 'admin')->first();
            $required = PermissionCatalog::configured()['roles']['admin'];
            $grants = $role?->permissions()->where($tables['permissions'].'.guard_name', 'web')->pluck($tables['permissions'].'.name')->all() ?? [];
            if ($role === null || array_diff($required, $grants) !== []) {
                throw new DomainException('The team must retain an active Admin with the complete catalog.');
            }

            $morph = (new User)->getMorphClass();
            $modelKey = $columns['model_morph_key'];
            $roleKey = $columns['role_pivot_key'] ?? 'role_id';
            $survivor = $team->members()->where('users.id', '!=', $userId)
                ->where('users.is_disabled', false)->where('users.requires_setup', false)
                ->whereNotNull('users.password')
                ->whereIn('users.id', DB::table($tables['model_has_roles'])->where($scope)
                    ->where('model_type', $morph)->where($roleKey, $role->getKey())->select($modelKey))
                ->lockForUpdate()->first(['users.id']);

            if ($survivor === null) {
                throw new DomainException('The team must retain an active Admin with the complete catalog.');
            }

            $subject = $scope + ['model_type' => $morph, $modelKey => $userId];
            DB::table($tables['model_has_permissions'])->where($subject)->delete();
            DB::table($tables['model_has_roles'])->where($subject)->delete();
            $membership->delete();

            return true;
        });
    }
}
