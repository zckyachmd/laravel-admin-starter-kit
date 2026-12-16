<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class TeamPermissions
{
    public function allows(User $user, int $teamId, string $capability = PermissionCatalog::ACCESS): bool
    {
        return $user->exists
            && $this->allowedAccountIds($teamId, [$user->id], $capability) !== [];
    }

    /**
     * Evaluate one bounded batch in one query without changing Spatie's active team.
     *
     * @param  list<int>  $candidateIds
     * @return list<int>
     */
    public function allowedAccountIds(int $teamId, array $candidateIds, string $capability = PermissionCatalog::ACCESS): array
    {
        if ($teamId < 1 || $candidateIds === [] || config('permission.teams') !== true
            || ! in_array($capability, PermissionCatalog::configured()['permissions'], true)) {
            return [];
        }

        $accounts = DB::table('users')
            ->whereIn('users.id', $candidateIds)
            ->where('users.is_disabled', false)
            ->where('users.requires_setup', false)
            ->whereExists(InstallationState::query()->where('locked', true)
                ->where('payload->permission_teams', true)
                ->whereNotNull('payload->permission_catalog_ready_at'))
            ->whereExists(fn (Builder $query): Builder => $query->from('portal_team_memberships as memberships')
                ->join('portal_teams as teams', 'teams.id', '=', 'memberships.portal_team_id')
                ->where('teams.id', $teamId)
                ->whereNull('teams.archived_at')
                ->whereColumn('memberships.user_id', 'users.id'));

        foreach (array_unique([PermissionCatalog::ACCESS, $capability]) as $permission) {
            $accounts->whereExists(fn (Builder $query): Builder => $this->roleGrant($query, $teamId, $permission));
        }

        return $accounts->orderBy('users.id')->pluck('users.id')->map(fn ($id): int => (int) $id)->all();
    }

    private function roleGrant(Builder $query, int $teamId, string $permission): Builder
    {
        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';
        $permissionKey = $columns['permission_pivot_key'] ?? 'permission_id';
        $teamKey = $columns['team_foreign_key'];

        return $query->from($tables['model_has_roles'].' as assignments')
            ->join($tables['roles'].' as roles', 'roles.id', '=', 'assignments.'.$roleKey)
            ->join($tables['role_has_permissions'].' as grants', 'grants.'.$roleKey, '=', 'roles.id')
            ->join($tables['permissions'].' as permissions', 'permissions.id', '=', 'grants.'.$permissionKey)
            ->whereColumn('assignments.'.$columns['model_morph_key'], 'users.id')
            ->where('assignments.model_type', (new User)->getMorphClass())
            ->where('assignments.'.$teamKey, $teamId)
            ->where('roles.'.$teamKey, $teamId)
            ->where('roles.guard_name', 'web')
            ->where('permissions.guard_name', 'web')
            ->where('permissions.name', $permission);
    }
}
