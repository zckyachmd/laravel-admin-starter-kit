<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class PortalPermissions
{
    public function allows(User $user, string $capability = PermissionCatalog::ACCESS): bool
    {
        return $user->exists && $this->allowedRecipientIds([$user->id], $capability) !== [];
    }

    /** @param list<string> $ids
     * @return list<string>
     */
    public function allowedRecipientIds(array $ids, string $capability): array
    {
        if ($ids === [] || ! $this->ready()) {
            return [];
        }

        $names = array_values(array_filter([PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN],
            fn (string $role): bool => in_array($capability, PlatformRoles::grants($role), true)));
        $roles = PlatformRoles::registered()->whereIn('name', $names);
        foreach (array_unique([PermissionCatalog::ACCESS, $capability]) as $grant) {
            $roles->whereHas('permissions', fn ($query) => $query->where(['name' => $grant, 'guard_name' => 'web']));
        }

        return DB::table(PlatformRoles::ASSIGNMENTS.' as assignments')
            ->join('users', 'users.id', '=', 'assignments.user_id')
            ->whereIn('users.id', $ids)
            ->where('users.is_disabled', false)->where('users.requires_setup', false)
            ->whereIn('assignments.role_id', $roles->select('id'))
            ->pluck('users.id')->map(fn ($id): string => (string) $id)->all();
    }

    public function isSuperAdmin(User $user): bool
    {
        if (! $user->exists || ! $this->ready()) {
            return false;
        }

        return DB::table('users')->where('users.id', $user->id)
            ->where('users.is_disabled', false)->where('users.requires_setup', false)
            ->whereExists(fn ($query) => $query->from(PlatformRoles::ASSIGNMENTS)
                ->whereColumn('user_id', 'users.id')
                ->whereIn('role_id', $this->completeSuperAdminRole()->select('id')))->exists();
    }

    public function hasPlatformRole(User $user): bool
    {
        return DB::table(PlatformRoles::ASSIGNMENTS)->where('user_id', $user->id)->exists();
    }

    public function adminRoleHasPortalAccess(): bool
    {
        return $this->ready() && $this->completeSuperAdminRole()->exists();
    }

    /** @return array<string, string>|null */
    public function roleDefinitionScope(): ?array
    {
        if (! $this->ready()) {
            return null;
        }
        if (config('permission.teams') !== true) {
            return [];
        }

        $team = DB::table('teams')->where('slug', 'default')->value('id');

        return is_string($team) ? [(string) config('permission.column_names.team_foreign_key') => $team] : null;
    }

    /**
     * Explicit app role definitions must not resolve to a team when the team
     * workspace exists. Keep the legacy default-team assignment mode intact.
     *
     * @return array<string, string|null>|null
     */
    public function applicationRoleDefinitionScope(): ?array
    {
        if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true) {
            return $this->ready() ? [config('permission.column_names.team_foreign_key') => null] : null;
        }

        return $this->roleDefinitionScope();
    }

    public function verifyGrantTarget(User $user): void
    {
        if (! $this->adminRoleHasPortalAccess()) {
            throw new DomainException('The platform role catalog must be reconciled before changing account roles.');
        }
        if ($this->hasPlatformRole($user)) {
            throw new DomainException('The target already has a platform role.');
        }
    }

    public function grant(User $user, string $role = PlatformRoles::SUPER_ADMIN): void
    {
        if ($user->getConnection()->transactionLevel() < 1 || ! $this->adminRoleHasPortalAccess()) {
            throw new DomainException('The platform role catalog must be reconciled before changing account roles.');
        }
        $grant = PlatformRoles::registered()->where('name', $role)->sole();
        DB::table(PlatformRoles::ASSIGNMENTS)->insert(['user_id' => $user->id, 'role_id' => $grant->id]);
    }

    /** Legacy workspace setup may still explicitly enroll accounts in the original team, not grant platform access. */
    public function syncAccountAccess(User $user): void
    {
        $scope = $this->roleDefinitionScope();
        if ($scope === null || $user->getConnection()->transactionLevel() === 0) {
            throw new DomainException('The team role catalog must be reconciled before changing memberships.');
        }
        if ($scope !== []) {
            DB::table('team_memberships')->insertOrIgnore(['team_id' => current($scope), 'user_id' => $user->id]);
        }
    }

    private function ready(): bool
    {
        $claim = InstallationState::read();

        return is_bool(config('permission.teams')) && $claim?->permission_catalog_ready_at !== null
            && $claim->permission_teams === config('permission.teams');
    }

    /** @return Builder<Role> */
    private function completeSuperAdminRole(): Builder
    {
        $required = PlatformRoles::grants(PlatformRoles::SUPER_ADMIN);

        return PlatformRoles::registered()->where('name', PlatformRoles::SUPER_ADMIN)
            ->whereHas('permissions', fn ($permissions) => $permissions->where('guard_name', 'web')->whereIn('name', $required), '=', count($required));
    }
}
