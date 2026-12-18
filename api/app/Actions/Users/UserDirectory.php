<?php

namespace App\Actions\Users;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Database\Eloquent\Builder;

final readonly class UserDirectory
{
    public function __construct(private TeamPermissions $permissions) {}

    /** @return list<array{id: int, public_id: string, name: string}> */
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
            $teamId = collect($availableTeams)->firstWhere('public_id', '===', $filters['team_id'])['id'] ?? null;
            abort_if($teamId === null, 404);
            $query->whereHas('teams', fn (Builder $teams) => $teams->active()->whereKey($teamId));
        }

        if (isset($filters['role'])) {
            $role = $filters['role'];
            $platformRole = PlatformRoles::nameForAccountColumn('users.id');
            if ($role === 'super-admin' || $role === 'app-admin') {
                $query->where($platformRole, '=', $role);
            } else {
                $query->whereNotExists($platformRole)->where('users.is_admin', $role === 'admin');
            }
        }

        return $query->forUserDirectory($filters['q'] ?? '', $filters['status'] ?? null, $filters['sort'] ?? 'name_asc');
    }

    /** @return Builder<User> */
    public function filteredStoredExport(array $filters, array $availableTeams): Builder
    {
        // Previously queued records contain a numeric team key. Only trusted stored filters use this adapter.
        if (is_int($filters['team_id'] ?? null)) {
            $team = collect($availableTeams)->firstWhere('id', '===', $filters['team_id']);
            abort_if($team === null, 404);
            $filters['team_id'] = $team['public_id'];
        }

        return $this->filtered($filters, $availableTeams);
    }

    /** @param Builder<User> $query
     * @param  list<int>|null  $teamIds
     */
    public function project(Builder $query, ?array $teamIds, bool $canChangeStatus): void
    {
        $query->select(['id', 'public_id', 'name', 'email', 'created_at', 'last_login_at', 'last_seen_at', 'is_admin', 'is_disabled', 'requires_setup']);
        if ($canChangeStatus) {
            $query->addSelect('status_revision')->selectRaw('CASE WHEN email_verified_at IS NULL THEN 0 ELSE 1 END AS email_verified')
                ->selectRaw('CASE WHEN two_factor_secret IS NOT NULL AND two_factor_confirmed_at IS NOT NULL THEN 1 ELSE 0 END AS totp_configured')
                ->withExists('passkeys');
        }
        if ($teamIds !== null) {
            $query->with(['teams' => fn ($relation) => $relation->active()->whereKey($teamIds)
                ->orderBy('teams.name')->orderBy('teams.id')->select(['teams.id', 'teams.public_id', 'teams.name'])]);
        }

    }

    /** @param iterable<User> $users
     * @return array<int, true>
     */
    public function securityAssistance(User $actor, iterable $users): array
    {
        if (! $actor->can(PermissionCatalog::RESEND_USER_VERIFICATION) && ! $actor->can(PermissionCatalog::RECOVER_USER_SIGN_IN)) {
            return [];
        }

        $eligible = [];
        foreach ($users as $user) {
            if (! $user->is($actor) && ! $user->is_admin && ! $user->is_disabled && ! $user->requires_setup) {
                $eligible[$user->id] = true;
            }
        }
        if ($eligible === []) {
            return [];
        }

        // All assignment records protect the target, including ones that no longer resolve to a display role.
        $protected = $actor->getConnection()->table(PlatformRoles::ASSIGNMENTS)
            ->whereIn('user_id', array_keys($eligible))->pluck('user_id');

        return array_diff_key($eligible, array_fill_keys($protected->all(), true));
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
