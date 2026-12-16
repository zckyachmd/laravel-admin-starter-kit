<?php

namespace App\Actions\Users;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Database\Eloquent\Builder;

final readonly class UserDirectory
{
    public function __construct(private TeamPermissions $permissions) {}

    /** @return list<array{id: int, name: string}> */
    public function teams(User $actor): array
    {
        if (config('permission.teams') !== true || config('auth.access.team_workspace_enabled') !== true) {
            return [];
        }

        // Observer access is purpose-limited and audited in its own team route.
        return $this->permissions->eligibleTeams($actor, PermissionCatalog::READ_USERS);
    }

    /** @return Builder<User> */
    public function filtered(array $filters, array $availableTeams): Builder
    {
        $query = User::query();
        if (isset($filters['team_id'])) {
            $teamId = (int) $filters['team_id'];
            abort_unless(in_array($teamId, array_column($availableTeams, 'id'), true), 404);
            $query->whereHas('teams', fn (Builder $teams) => $teams->active()->whereKey($teamId));
        }

        return $query->forUserDirectory($filters['q'] ?? '', $filters['status'] ?? null, $filters['sort'] ?? 'name_asc');
    }

    /** @return array{total: int, active: int, disabled: int, requires_setup: int} */
    public function stats(): array
    {
        $stats = User::query()->toBase()->selectRaw(
            'COUNT(*) AS total,
            SUM(CASE WHEN NOT is_disabled AND NOT requires_setup THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN is_disabled AND NOT requires_setup THEN 1 ELSE 0 END) AS disabled,
            SUM(CASE WHEN requires_setup THEN 1 ELSE 0 END) AS requires_setup',
        )->first();

        return ['total' => (int) $stats->total, 'active' => (int) $stats->active,
            'disabled' => (int) $stats->disabled, 'requires_setup' => (int) $stats->requires_setup];
    }
}
