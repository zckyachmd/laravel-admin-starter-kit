<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Support\PublicIds;
use DomainException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class TeamAdministratorGuard
{
    public function holdsCompleteRole(string $teamId, User $actor): bool
    {
        $role = $this->adminRole($teamId);

        return $role !== null && $this->hasCompleteGrants($role)
            && $this->assignments($teamId, $role, $actor->getMorphClass())
                ->where(config('permission.column_names.model_morph_key'), $actor->id)->exists();
    }

    /**
     * This is a display projection of explicit scoped role assignments, not an authorization check.
     *
     * @param  list<string>  $memberIds
     * @return list<string>
     */
    public function assignedAdminIds(Team $team, array $memberIds): array
    {
        if ($memberIds === []) {
            return [];
        }

        $columns = config('permission.column_names');
        $teamColumn = $columns['team_foreign_key'];
        $memberColumn = $columns['model_morph_key'];
        $roleColumn = $columns['role_pivot_key'] ?? 'role_id';

        return DB::table(config('permission.table_names.model_has_roles').' as assignment')
            ->join(config('permission.table_names.roles').' as role', 'role.id', '=', 'assignment.'.$roleColumn)
            ->where('role.'.$teamColumn, $team->id)
            ->where('role.guard_name', 'web')->where('role.name', 'admin')
            ->where('assignment.'.$teamColumn, $team->id)
            ->where('assignment.model_type', (new User)->getMorphClass())
            ->whereIn('assignment.'.$memberColumn, $memberIds)
            ->distinct()->pluck('assignment.'.$memberColumn)->all();
    }

    /** A scoped EXISTS query correlated to the outer roster users table. */
    public function rosterAdminAssignment(Team $team): Builder
    {
        $columns = config('permission.column_names');
        $teamColumn = $columns['team_foreign_key'];
        $memberColumn = $columns['model_morph_key'];
        $roleColumn = $columns['role_pivot_key'] ?? 'role_id';
        $connection = $team->getConnection();
        $grammar = $connection->getQueryGrammar();
        $memberMatch = $grammar->wrap('assignment.'.$memberColumn).' = '.PublicIds::asText($connection, 'users.id')->getValue($grammar);

        return $connection->table(config('permission.table_names.model_has_roles').' as assignment')
            ->selectRaw('1')
            ->join(config('permission.table_names.roles').' as role', 'role.id', '=', 'assignment.'.$roleColumn)
            ->where('role.'.$teamColumn, $team->id)
            ->where('role.guard_name', 'web')->where('role.name', 'admin')
            ->where('assignment.'.$teamColumn, $team->id)
            ->where('assignment.model_type', (new User)->getMorphClass())
            ->whereRaw($memberMatch);
    }

    /** Call inside a transaction with the affected team row locked. */
    public function hasSystemAdminRole(Team $team, string $userId): bool
    {
        $role = $this->adminRole($team->id, lock: true);

        return $role !== null && $this->assignments($team->id, $role, (new User)->getMorphClass())
            ->where(config('permission.column_names.model_morph_key'), $userId)->lockForUpdate()->first() !== null;
    }

    /** Call inside a transaction with the affected team row locked. */
    public function requireReplacement(Team $team, string $excludedUserId): void
    {
        $role = $this->adminRole($team->id, lock: true);
        if ($role !== null && $this->hasCompleteGrants($role, lock: true)) {
            $assignments = config('permission.table_names.model_has_roles');
            $columns = config('permission.column_names');
            // A locking join, not a consistent-read subquery, observes grants committed before we acquired the team lock.
            $eligible = $team->members()
                ->join($assignments, $assignments.'.'.$columns['model_morph_key'], '=', PublicIds::asText($team->getConnection(), 'users.id'))
                ->where($assignments.'.'.$columns['team_foreign_key'], $team->getKey())
                ->where($assignments.'.model_type', (new User)->getMorphClass())
                ->where($assignments.'.'.($columns['role_pivot_key'] ?? 'role_id'), $role->getKey())
                ->where('users.id', '!=', $excludedUserId)
                ->where('users.is_disabled', false)->where('users.requires_setup', false)
                ->whereNotNull('users.password')->orderBy('users.id')->lockForUpdate()->first(['users.id']);

            if ($eligible !== null) {
                return;
            }
        }

        throw new DomainException('The team must retain an active Admin with the complete catalog.');
    }

    private function adminRole(string $teamId, bool $lock = false): ?Role
    {
        return Role::query()->where(config('permission.column_names.team_foreign_key'), $teamId)
            ->where('guard_name', 'web')->where('name', 'admin')->when($lock, fn ($query) => $query->lockForUpdate())->first();
    }

    private function hasCompleteGrants(Role $role, bool $lock = false): bool
    {
        $permissionTable = config('permission.table_names.permissions');
        $grants = $role->permissions()->where($permissionTable.'.guard_name', 'web')
            ->when($lock, fn ($query) => $query->lockForUpdate())->pluck($permissionTable.'.name')->all();

        return array_diff(PermissionCatalog::teamScoped(PermissionCatalog::configured()['roles']['admin']), $grants) === [];
    }

    private function assignments(string $teamId, Role $role, string $morph): Builder
    {
        $columns = config('permission.column_names');

        return DB::table(config('permission.table_names.model_has_roles'))
            ->where($columns['team_foreign_key'], $teamId)
            ->where('model_type', $morph)
            ->where($columns['role_pivot_key'] ?? 'role_id', $role->getKey());
    }
}
