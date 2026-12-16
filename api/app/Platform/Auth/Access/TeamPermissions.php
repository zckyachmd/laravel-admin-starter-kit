<?php

namespace App\Platform\Auth\Access;

use App\Models\Team;
use App\Models\User;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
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

    public function allowsInAnyTeam(User $user, string $capability): bool
    {
        return $this->eligibleTeamQuery($user, $capability)?->exists() ?? false;
    }

    /** @return list<array{id: int, name: string}> */
    public function eligibleTeams(User $user): array
    {
        return $this->eligibleTeamQuery($user, PermissionCatalog::ACCESS)
            ?->orderBy('teams.id')->get(['teams.id', 'teams.name'])
            ->map(fn (object $team): array => ['id' => (int) $team->id, 'name' => (string) $team->name])->all() ?? [];
    }

    private function eligibleTeamQuery(User $user, string $capability): ?Builder
    {
        if (config('permission.teams') !== true || ! $user->exists
            || ! in_array($capability, PermissionCatalog::configured()['permissions'], true)) {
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

    /** @return EloquentBuilder<Team> */
    public function requestableTeams(User $user): EloquentBuilder
    {
        // Requestable means active, without both current membership and the access grant.
        return Team::query()->active()->whereNotExists(fn (Builder $membership): Builder => $membership
            ->from('team_memberships')->whereColumn('team_memberships.team_id', 'teams.id')
            ->where('team_memberships.user_id', $user->id)
            ->whereExists(fn (Builder $roles): Builder => $this->roleGrant($roles, null, PermissionCatalog::ACCESS, $user->id)));
    }

    private function roleGrant(Builder $query, ?int $teamId, string $permission, ?int $userId = null): Builder
    {
        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';
        $permissionKey = $columns['permission_pivot_key'] ?? 'permission_id';
        $teamKey = $columns['team_foreign_key'];

        $grants = $query->from($tables['model_has_roles'].' as assignments')
            ->join($tables['roles'].' as roles', 'roles.id', '=', 'assignments.'.$roleKey)
            ->join($tables['role_has_permissions'].' as grants', 'grants.'.$roleKey, '=', 'roles.id')
            ->join($tables['permissions'].' as permissions', 'permissions.id', '=', 'grants.'.$permissionKey)
            ->where('assignments.model_type', (new User)->getMorphClass())
            ->whereColumn('assignments.'.$teamKey, 'roles.'.$teamKey)
            ->where('roles.guard_name', 'web')
            ->where('permissions.guard_name', 'web')
            ->where('permissions.name', $permission);
        if ($userId === null) {
            $grants->whereColumn('assignments.'.$columns['model_morph_key'], 'users.id');
        } else {
            $grants->where('assignments.'.$columns['model_morph_key'], $userId);
        }

        return $teamId === null ? $grants->whereColumn('roles.'.$teamKey, 'teams.id')
            : $grants->where('roles.'.$teamKey, $teamId);
    }
}
