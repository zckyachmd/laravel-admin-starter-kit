<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

final class TeamRosterQuery
{
    public const array STATUSES = ['active', 'disabled', 'setup'];

    public const array ROLES = ['owner', 'admin', 'member'];

    public const array SORTS = ['name_asc', 'name_desc', 'status_asc', 'status_desc', 'role_asc', 'role_desc'];

    /** @param Builder<User> $users */
    public static function apply(Builder $users, Team $team, TeamAdministratorGuard $admins, array $filters): void
    {
        $users->whereHas('teams', fn ($teams) => $teams->active()->whereKey($team->id))
            ->forUserDirectory($filters['q'] ?? '', null, $filters['sort'] ?? 'name_asc');

        $status = $filters['status'] ?? null;
        if ($status === 'setup') {
            $users->where('users.requires_setup', true);
        } elseif ($status !== null) {
            $users->where('users.requires_setup', false)->where('users.is_disabled', $status === 'disabled');
        }

        $role = $filters['role'] ?? null;
        $owner = $team->getAttribute('owner_user_id');
        $assignment = $admins->rosterAdminAssignment($team);
        if ($role === 'owner') {
            $users->where('users.id', $owner);
        } elseif ($role === 'admin' || $role === 'member') {
            if ($owner !== null) {
                $users->where('users.id', '!=', $owner);
            }
            $role === 'admin' ? $users->whereExists($assignment) : $users->whereNotExists($assignment);
        }

        $sort = $filters['sort'] ?? 'name_asc';
        $direction = str_ends_with($sort, '_desc') ? 'desc' : 'asc';
        if (str_starts_with($sort, 'status_')) {
            $users->reorder()->orderByRaw('CASE WHEN users.requires_setup THEN 2 WHEN users.is_disabled THEN 1 ELSE 0 END '.$direction)
                ->orderBy('users.name')->orderBy('users.id');
        } elseif (str_starts_with($sort, 'role_')) {
            $case = 'CASE WHEN users.id = ? THEN 0 WHEN EXISTS ('.$assignment->toSql().') THEN 1 ELSE 2 END';
            $users->reorder()->orderByRaw($case.' '.$direction, [$owner, ...$assignment->getBindings()])
                ->orderBy('users.name')->orderBy('users.id');
        }
    }

    /** @return 'active'|'disabled'|'setup' */
    public static function accountStatus(User $user): string
    {
        return $user->requires_setup ? 'setup' : ($user->is_disabled ? 'disabled' : 'active');
    }
}
