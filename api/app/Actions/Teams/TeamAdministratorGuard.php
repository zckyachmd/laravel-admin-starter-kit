<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use DomainException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

/** Call only inside a transaction with the affected team row already locked. */
final class TeamAdministratorGuard
{
    public function hasSystemAdminRole(Team $team, int $userId): bool
    {
        $role = $this->adminRole($team);

        return $role !== null && $this->assignments($team, $role)
            ->where(config('permission.column_names.model_morph_key'), $userId)->lockForUpdate()->first() !== null;
    }

    public function requireReplacement(Team $team, int $excludedUserId): void
    {
        $role = $this->adminRole($team);
        $required = PermissionCatalog::configured()['roles']['admin'];
        $permissionTable = config('permission.table_names.permissions');
        $grants = $role?->permissions()->where($permissionTable.'.guard_name', 'web')
            ->lockForUpdate()->pluck($permissionTable.'.name')->all() ?? [];

        if ($role !== null && array_diff($required, $grants) === []) {
            $assignments = config('permission.table_names.model_has_roles');
            $columns = config('permission.column_names');
            // A locking join, not a consistent-read subquery, observes grants committed before we acquired the team lock.
            $eligible = $team->members()
                ->join($assignments, $assignments.'.'.$columns['model_morph_key'], '=', 'users.id')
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

    private function adminRole(Team $team): ?Role
    {
        return Role::query()->where(config('permission.column_names.team_foreign_key'), $team->getKey())
            ->where('guard_name', 'web')->where('name', 'admin')->lockForUpdate()->first();
    }

    private function assignments(Team $team, Role $role): Builder
    {
        $columns = config('permission.column_names');

        return DB::table(config('permission.table_names.model_has_roles'))
            ->where($columns['team_foreign_key'], $team->getKey())
            ->where('model_type', (new User)->getMorphClass())
            ->where($columns['role_pivot_key'] ?? 'role_id', $role->getKey());
    }
}
