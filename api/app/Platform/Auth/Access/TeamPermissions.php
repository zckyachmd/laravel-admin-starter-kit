<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use App\Platform\Installation\InstallationState;
use App\Support\PublicIds;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class TeamPermissions
{
    public function allows(User $user, string $teamId, string $capability = PermissionCatalog::ACCESS): bool
    {
        return $user->exists
            && $this->allowedAccountIds($teamId, [$user->id], $capability) !== [];
    }

    /**
     * Validate installation state once, then evaluate a bounded batch without changing Spatie's active team.
     *
     * @param  list<string>  $candidateIds
     * @return list<string>
     */
    public function allowedAccountIds(string $teamId, array $candidateIds, string $capability = PermissionCatalog::ACCESS): array
    {
        if (! PublicIds::valid($teamId) || $candidateIds === [] || config('permission.teams') !== true
            || ! in_array($capability, PermissionCatalog::teamScoped(PermissionCatalog::configured()['permissions']), true)) {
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

        return $accounts->orderBy('users.id')->pluck('users.id')->map(fn ($id): string => (string) $id)->all();
    }

    public function allowsInAnyTeam(User $user, string $capability): bool
    {
        return $this->eligibleTeamQuery($user, $capability)?->exists() ?? false;
    }

    /** @return list<array{id: string, name: string}> */
    public function eligibleTeams(User $user, string $capability = PermissionCatalog::ACCESS): array
    {
        return $this->eligibleTeamQuery($user, $capability)
            ?->orderBy('teams.id')->get(['teams.id', 'teams.name'])
            ->map(fn (object $team): array => ['id' => (string) $team->id, 'name' => (string) $team->name])->all() ?? [];
    }

    private function eligibleTeamQuery(User $user, string $capability): ?Builder
    {
        if (config('permission.teams') !== true || ! $user->exists
            || ! in_array($capability, PermissionCatalog::teamScoped(PermissionCatalog::configured()['permissions']), true)) {
            return null;
        }
        $state = InstallationState::read();
        if ($state?->permission_teams !== true || $state->permission_catalog_ready_at === null) {
            return null;
        }

        $query = DB::table('teams')->join('team_memberships as memberships', 'memberships.team_id', '=', 'teams.id')
            ->join('users', 'users.id', '=', 'memberships.user_id')
            ->where('users.id', $user->id)->where('users.is_disabled', false)->where('users.requires_setup', false)
            ->whereNull('teams.archived_at');
        foreach (array_unique([PermissionCatalog::ACCESS, $capability]) as $permission) {
            $query->whereExists(fn (Builder $grant): Builder => $this->roleGrant($grant, null, $permission));
        }

        return $query;
    }

    public function hasActiveMembership(User $user): bool
    {
        return DB::table('team_memberships as memberships')->join('teams', 'teams.id', '=', 'memberships.team_id')
            ->where('memberships.user_id', $user->id)->whereNull('teams.archived_at')->exists();
    }

    public function hasActiveRoleAssignment(User $user): bool
    {
        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $teamKey = $columns['team_foreign_key'];
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';

        return DB::table($tables['model_has_roles'].' as assignments')
            ->join($tables['roles'].' as roles', 'roles.id', '=', 'assignments.'.$roleKey)
            ->join('teams', 'teams.id', '=', 'roles.'.$teamKey)
            ->whereColumn('assignments.'.$teamKey, 'roles.'.$teamKey)
            ->where('roles.guard_name', 'web')->whereNull('teams.archived_at')
            ->where('assignments.'.$columns['model_morph_key'], $user->id)
            ->where('assignments.model_type', $user->getMorphClass())->exists();
    }

    private function roleGrant(Builder $query, ?string $teamId, string $permission): Builder
    {
        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';
        $permissionKey = $columns['permission_pivot_key'] ?? 'permission_id';
        $teamKey = $columns['team_foreign_key'];

        $connection = DB::connection();
        $grammar = $connection->getQueryGrammar();
        $memberMatch = $grammar->wrap('assignments.'.$columns['model_morph_key'])
            .' = '.PublicIds::asText($connection, 'users.id')->getValue($grammar);

        $grants = $query->from($tables['model_has_roles'].' as assignments')
            ->join($tables['roles'].' as roles', 'roles.id', '=', 'assignments.'.$roleKey)
            ->join($tables['role_has_permissions'].' as grants', 'grants.'.$roleKey, '=', 'roles.id')
            ->join($tables['permissions'].' as permissions', 'permissions.id', '=', 'grants.'.$permissionKey)
            ->where('assignments.model_type', (new User)->getMorphClass())
            ->whereColumn('assignments.'.$teamKey, 'roles.'.$teamKey)
            ->where('roles.guard_name', 'web')
            ->where('permissions.guard_name', 'web')
            ->where('permissions.name', $permission)
            ->whereRaw($memberMatch);

        return $teamId === null ? $grants->whereColumn('roles.'.$teamKey, 'teams.id')
            : $grants->where('roles.'.$teamKey, $teamId);
    }
}
