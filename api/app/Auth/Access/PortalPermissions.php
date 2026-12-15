<?php

namespace App\Auth\Access;

use App\Models\User;
use DomainException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class PortalPermissions
{
    public function allows(User $user, PortalCapability $capability = PortalCapability::Access): bool
    {
        if (! $user->is_admin || $user->is_disabled) {
            return false;
        }

        if (! $this->enforced()) {
            return true;
        }

        $scope = $this->readyScope();
        if ($user->requires_setup || ! $user->exists || $scope === null
            || ! $this->hasDefaultMembership($scope, $user)) {
            return false;
        }

        $admin = $this->adminRoleWithAccess($scope, $capability);
        if ($admin === null) {
            return false;
        }

        $assigned = $this->rolePivot()->where($this->identity($user, $scope))->limit(2)->pluck($this->roleKey());

        return $assigned->count() === 1 && (string) $assigned->first() === (string) $admin->getKey();
    }

    public function adminRoleHasPortalAccess(): bool
    {
        if (! $this->enforced()) {
            return true;
        }

        $scope = $this->readyScope();

        return $scope !== null && $this->adminRoleWithAccess($scope) !== null;
    }

    /** @return array<string, int>|null */
    public function roleDefinitionScope(): ?array
    {
        return $this->enforced() ? $this->readyScope() : null;
    }

    public function verifyGrantTarget(User $user): void
    {
        if ($this->claim()?->permission_catalog_ready_at === null && ! $this->enforced()) {
            return;
        }

        $scope = $this->readyScope();
        if ($scope === null || ! $this->hasDefaultMembership($scope, $user)) {
            throw new DomainException('The target must be a Member of the default portal team.');
        }

        $member = Role::query()->where($scope)->where('name', 'member')->where('guard_name', 'web')->first();
        $assigned = $this->rolePivot()->where($this->identity($user, $scope))->limit(2)->pluck($this->roleKey());
        if ($member === null || $assigned->count() !== 1 || (string) $assigned->first() !== (string) $member->getKey()) {
            throw new DomainException('The target portal role must be reconciled before promotion.');
        }
    }

    /** Synchronize only the pre-existing installer/import/console grant flows. */
    public function syncFromLegacy(User $user): void
    {
        $claim = $this->claim();
        if ($claim?->permission_catalog_ready_at === null && ! $this->enforced()) {
            return;
        }

        $scope = $this->readyScope();
        $connection = $user->getConnection();
        if ($scope === null || $connection->transactionLevel() === 0) {
            throw new DomainException('The portal role catalog must be reconciled before changing account roles.');
        }

        $catalog = Role::query()->where($scope)->where('guard_name', 'web')
            ->whereIn('name', ['admin', 'member'])->get()->keyBy('name');
        $role = $catalog->get($user->is_admin ? 'admin' : 'member');
        if ($catalog->count() !== 2 || $role === null) {
            throw new DomainException('The default portal roles are unavailable.');
        }

        $identity = $this->identity($user, $scope);
        $this->rolePivot()->where($identity)->whereIn($this->roleKey(), $catalog->modelKeys())
            ->where($this->roleKey(), '!=', $role->getKey())->delete();
        $this->rolePivot()->insertOrIgnore($identity + [$this->roleKey() => $role->getKey()]);

        if ($scope !== []) {
            $this->membership()->insertOrIgnore([
                'portal_team_id' => current($scope), 'user_id' => $user->getKey(),
            ]);
        }
    }

    private function enforced(): bool
    {
        return config('permission.enforce_portal_access') === true;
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

    private function adminRoleWithAccess(array $scope, PortalCapability $capability = PortalCapability::Access): ?Role
    {
        $query = Role::query()->where($scope)->where('name', 'admin')->where('guard_name', 'web')
            ->whereHas('permissions', fn ($permissions) => $permissions
                ->where('name', PortalCapability::Access->value)->where('guard_name', 'web'));

        if ($capability !== PortalCapability::Access) {
            $query->whereHas('permissions', fn ($permissions) => $permissions
                ->where('name', $capability->value)->where('guard_name', 'web'));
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
