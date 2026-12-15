<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use DomainException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class PortalPermissions
{
    public function allows(User $user, string $capability = PermissionCatalog::ACCESS): bool
    {
        if (! $user->is_admin || $user->is_disabled || $user->requires_setup || ! $user->exists) {
            return false;
        }

        $scope = $this->readyScope();
        if ($scope === null || ! $this->hasDefaultMembership($scope, $user)) {
            return false;
        }

        $admin = $this->adminRoleWithAccess($scope, $capability);
        if ($admin === null) {
            return false;
        }

        $assigned = $this->rolePivot()->where($this->identity($user, $scope))->limit(2)->pluck($this->roleKey());

        return $assigned->count() === 1 && (string) $assigned->first() === (string) $admin->getKey();
    }

    /**
     * Evaluate persisted accounts in one candidate batch using the same Portal
     * access, required capability and exact assignment as allows().
     *
     * @param  list<int>  $ids
     * @return list<int>
     */
    public function allowedRecipientIds(array $ids, string $capability): array
    {
        if ($ids === []) {
            return [];
        }

        $scope = $this->readyScope();
        if ($scope === null) {
            return [];
        }

        $admin = $this->adminRoleWithAccess($scope, $capability);
        if ($admin === null) {
            return [];
        }

        $modelKey = (string) config('permission.column_names.model_morph_key');
        $roleColumn = DB::connection()->getQueryGrammar()->wrap($this->roleKey());
        $assignments = $this->rolePivot()->where($scope)
            ->where('model_type', (new User)->getMorphClass())
            ->whereIn($modelKey, $ids)
            ->select($modelKey)
            ->groupBy($modelKey)
            ->havingRaw('COUNT(*) = 1')
            ->havingRaw('MAX('.$roleColumn.') = ?', [$admin->getKey()]);

        $accounts = User::query()
            ->where('is_admin', true)
            ->where('is_disabled', false)
            ->where('requires_setup', false)
            ->whereIn('id', $assignments);

        if ($scope !== []) {
            $accounts->whereIn('id', $this->membership()->where('portal_team_id', current($scope))->select('user_id'));
        }

        return $accounts->pluck('id')->map(fn ($id): int => (int) $id)->values()->all();
    }

    public function adminRoleHasPortalAccess(): bool
    {
        $scope = $this->readyScope();

        return $scope !== null && $this->adminRoleWithAccess($scope) !== null;
    }

    /** @return array<string, int>|null */
    public function roleDefinitionScope(): ?array
    {
        return $this->readyScope();
    }

    public function verifyGrantTarget(User $user): void
    {
        $scope = $this->readyScope();
        if ($scope === null || ! $this->hasDefaultMembership($scope, $user)) {
            throw new DomainException('The target must be in the default portal team.');
        }

        if ($this->rolePivot()->where($this->identity($user, $scope))->exists()) {
            throw new DomainException('The target portal role must be reconciled before promotion.');
        }
    }

    /** Synchronize the reserved Admin assignment and default-team membership for a verified account write. */
    public function syncAccountAccess(User $user): void
    {
        $scope = $this->readyScope();
        $connection = $user->getConnection();
        if ($scope === null || $connection->transactionLevel() === 0) {
            throw new DomainException('The portal role catalog must be reconciled before changing account roles.');
        }

        $admin = Role::query()->where($scope)->where('guard_name', 'web')->where('name', 'admin')->first();
        if ($admin === null) {
            throw new DomainException('The default Admin role is unavailable.');
        }

        $entry = $this->identity($user, $scope) + [$this->roleKey() => $admin->getKey()];
        if ($user->is_admin) {
            $this->rolePivot()->insertOrIgnore($entry);
        } else {
            $this->rolePivot()->where($entry)->delete();
        }

        if ($scope !== []) {
            $this->membership()->insertOrIgnore([
                'portal_team_id' => current($scope), 'user_id' => $user->getKey(),
            ]);
        }
    }

    private function readyScope(): ?array
    {
        $claim = $this->claim();
        $teams = config('permission.teams');
        if (! is_bool($teams) || $claim?->permission_catalog_ready_at === null
            || ! in_array($claim->permission_teams, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
            return null;
        }

        if (! $teams) {
            return [];
        }

        $team = DB::table('portal_teams')->where('slug', 'default')->value('id');

        return is_numeric($team) ? [(string) config('permission.column_names.team_foreign_key') => (int) $team] : null;
    }

    private function claim(): ?object
    {
        return DB::table('first_admin_claims')->where('id', 1)->first(['permission_teams', 'permission_catalog_ready_at']);
    }

    private function adminRoleWithAccess(array $scope, string $capability = PermissionCatalog::ACCESS): ?Role
    {
        $query = Role::query()->where($scope)->where('name', 'admin')->where('guard_name', 'web')
            ->whereHas('permissions', fn ($permissions) => $permissions
                ->where('name', PermissionCatalog::ACCESS)->where('guard_name', 'web'));

        if ($capability !== PermissionCatalog::ACCESS) {
            $query->whereHas('permissions', fn ($permissions) => $permissions
                ->where('name', $capability)->where('guard_name', 'web'));
        }

        return $query->first();
    }

    private function hasDefaultMembership(array $scope, User $user): bool
    {
        return $scope === [] || $this->membership()->where('portal_team_id', current($scope))
            ->where('user_id', $user->getKey())->exists();
    }

    private function identity(User $user, array $scope): array
    {
        return $scope + [config('permission.column_names.model_morph_key') => $user->getKey(), 'model_type' => $user->getMorphClass()];
    }

    private function rolePivot(): Builder
    {
        return DB::table(config('permission.table_names.model_has_roles'));
    }

    private function membership(): Builder
    {
        return DB::table('portal_team_memberships');
    }

    private function roleKey(): string
    {
        return config('permission.column_names.role_pivot_key') ?? 'role_id';
    }
}
