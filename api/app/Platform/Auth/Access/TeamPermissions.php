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
     * Validate installation state once, then evaluate a bounded batch without changing Spatie's active team.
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

        $state = InstallationState::read();
        if ($state?->permission_teams !== true || $state->permission_catalog_ready_at === null) {
            return [];
        }

        $accounts = DB::table('users')
            ->whereIn('users.id', $candidateIds)
            ->where('users.is_disabled', false)
            ->where('users.requires_setup', false)
            ->whereExists(fn (Builder $query): Builder => $query->from('team_memberships as memberships')
                ->join('teams as teams', 'teams.id', '=', 'memberships.team_id')
                ->where('teams.id', $teamId)
                ->whereNull('teams.archived_at')
                ->whereColumn('memberships.user_id', 'users.id'));

        foreach (array_unique([PermissionCatalog::ACCESS, $capability]) as $permission) {
            $accounts->whereExists(fn (Builder $query): Builder => $this->roleGrant($query, $teamId, $permission));
        }

        return $accounts->orderBy('users.id')->pluck('users.id')->map(fn ($id): int => (int) $id)->all();
    }

    /** @return list<array{id: int, name: string}> */
    public function eligibleTeams(User $user): array
    {
        if (config('permission.teams') !== true || ! $user->exists) {
            return [];
        }
        $state = InstallationState::read();
        if ($state?->permission_teams !== true || $state->permission_catalog_ready_at === null) {
            return [];
        }

        return DB::table('teams')->join('team_memberships as memberships', 'memberships.team_id', '=', 'teams.id')
            ->join('users', 'users.id', '=', 'memberships.user_id')
            ->where('users.id', $user->id)->where('users.is_disabled', false)->where('users.requires_setup', false)
            ->whereNull('teams.archived_at')
            ->whereExists(fn (Builder $query): Builder => $this->roleGrant($query, 'teams.id', PermissionCatalog::ACCESS))
            ->orderBy('teams.id')->get(['teams.id', 'teams.name'])
            ->map(fn (object $team): array => ['id' => (int) $team->id, 'name' => (string) $team->name])->all();
    }

    private function roleGrant(Builder $query, int|string $teamId, string $permission): Builder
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
            ->whereColumn('roles.'.$teamKey, 'assignments.'.$teamKey)
            ->when(is_int($teamId),
                fn (Builder $assignments): Builder => $assignments->where('assignments.'.$teamKey, $teamId),
                fn (Builder $assignments): Builder => $assignments->whereColumn('assignments.'.$teamKey, $teamId))
            ->where('roles.guard_name', 'web')
            ->where('permissions.guard_name', 'web')
            ->where('permissions.name', $permission);
    }
}
