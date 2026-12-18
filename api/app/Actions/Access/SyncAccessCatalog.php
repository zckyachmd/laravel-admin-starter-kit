<?php

namespace App\Actions\Access;

use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

final class SyncAccessCatalog
{
    /** @return array{permissions_added: int, admin_grants_added: int, templates_added: int} */
    public function __invoke(): array
    {
        $catalog = PermissionCatalog::configured();
        $teams = config('permission.teams');
        $teamKey = config('permission.column_names.team_foreign_key');
        $roleTable = config('permission.table_names.roles');
        $rolePivot = config('permission.table_names.model_has_roles');

        if (! is_bool($teams) || ! is_string($teamKey) || ! is_string($roleTable) || ! is_string($rolePivot)
            || ! Schema::hasTable(InstallationState::TABLE)
            || ! Schema::hasTable($roleTable) || ! Schema::hasTable($rolePivot)
            || Schema::hasColumn($rolePivot, $teamKey) !== $teams
            || Schema::hasColumn($roleTable, $teamKey) !== ($teams || config('permission.testing') === true)) {
            throw new DomainException('Restore the original installed teams configuration and migrate before syncing definitions.');
        }

        $result = DB::transaction(function () use ($catalog, $teams, $teamKey): array {
            $claim = InstallationState::read(lock: true);

            if ($claim?->permission_catalog_ready_at === null
                || ! in_array($claim->permission_teams, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
                throw new DomainException('Reconcile the installed permission catalog and keep its original teams mode before syncing.');
            }

            $scope = [];
            if ($teams) {
                $teamId = DB::table('teams')->where('slug', 'default')->value('id');
                if (! is_string($teamId)) {
                    throw new DomainException('The installed default team is unavailable; no team was created.');
                }
                $scope[$teamKey] = (string) $teamId;
            }

            $roles = Role::query()->where($scope)->where('guard_name', 'web')
                ->whereIn('name', array_keys($catalog['roles']))->lockForUpdate()->with('permissions')->get()->keyBy('name');
            $admin = $roles->get('admin');

            if ($admin === null) {
                throw new DomainException('Reserved roles do not match the installed policy; no permissions were changed.');
            }

            $adminGrants = $this->grants($admin);
            $permissionNames = array_values(array_unique([...$catalog['permissions'], ...PlatformRoles::grants(PlatformRoles::SUPER_ADMIN),
                ...PlatformRoles::grants(PlatformRoles::APP_ADMIN)]));
            $storedPermissions = Permission::query()->where('guard_name', 'web')->whereIn('name', $permissionNames)
                ->get()->toBase()->keyBy('name');
            $newPermissions = array_diff($permissionNames, $storedPermissions->keys()->all());
            $adminAdditions = array_diff($catalog['roles']['admin'], $adminGrants);

            if (! in_array('portal.access', $adminGrants, true) || array_diff($adminGrants, $catalog['roles']['admin']) !== []
                || array_diff($adminAdditions, $newPermissions) !== []) {
                throw new DomainException('Reserved Admin grants differ from the catalog beyond additive new permissions; no grants were changed.');
            }

            $super = PlatformRoles::registered()->where('name', PlatformRoles::SUPER_ADMIN)->lockForUpdate()->first();
            $limited = PlatformRoles::registered()->where('name', PlatformRoles::APP_ADMIN)->lockForUpdate()->first();
            if ($super === null || $limited === null) {
                throw new DomainException('The platform roles must be initialized before syncing grants.');
            }
            $full = PlatformRoles::grants(PlatformRoles::SUPER_ADMIN);
            $limitedGrants = PlatformRoles::grants(PlatformRoles::APP_ADMIN);
            $platformAdditions = array_diff($full, $this->grants($super));
            if (array_diff($this->grants($super), $full) !== [] || array_diff($platformAdditions, $newPermissions) !== []
                || array_diff($this->grants($limited), $limitedGrants) !== []
                || array_diff($limitedGrants, $this->grants($limited)) !== []) {
                throw new DomainException('Platform grants differ from the catalog beyond additive new permissions; no grants were changed.');
            }

            // Existing named templates could already be assigned or pre-date their catalog declaration.
            // A name match alone is therefore never ownership or permission to overwrite.
            foreach ($roles as $name => $role) {
                if ($name === 'admin') {
                    continue;
                }
                $roleKey = config('permission.column_names.role_pivot_key') ?? 'role_id';
                if (DB::table(config('permission.table_names.model_has_roles'))->where($roleKey, $role->getKey())->exists()) {
                    throw new DomainException('An assigned role cannot be adopted as a catalog template.');
                }

                $expected = $catalog['roles'][$name];
                sort($expected);
                if ($this->grants($role) !== $expected) {
                    throw new DomainException('An existing role does not match its named template; no existing role was overwritten.');
                }
            }

            foreach ($newPermissions as $name) {
                $storedPermissions->put($name, Permission::query()->create(['name' => $name, 'guard_name' => 'web']));
            }
            if ($adminAdditions !== []) {
                $admin->permissions()->syncWithoutDetaching($storedPermissions->only($adminAdditions)->pluck('id')->all());
            }

            if ($platformAdditions !== []) {
                $super->permissions()->syncWithoutDetaching($storedPermissions->only($platformAdditions)->pluck('id')->all());
            }

            $templatesAdded = 0;
            foreach ($catalog['roles'] as $name => $grants) {
                if ($roles->has($name)) {
                    continue;
                }

                $role = new Role($scope + ['name' => $name, 'guard_name' => 'web']);
                if (! $role->save()) {
                    throw new DomainException('A catalog role template could not be added.');
                }
                $role->permissions()->syncWithoutDetaching($storedPermissions->only($grants)->pluck('id')->all());
                $templatesAdded++;
            }

            return ['permissions_added' => count($newPermissions), 'admin_grants_added' => count($adminAdditions),
                'templates_added' => $templatesAdded];
        });

        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $result;
    }

    /** @return list<string> */
    private function grants(Role $role): array
    {
        if ($role->permissions->contains(fn (Permission $permission): bool => $permission->guard_name !== 'web')) {
            throw new DomainException('An existing portal role has permissions from another guard; no grants were changed.');
        }

        $names = $role->permissions->pluck('name')->all();
        sort($names);

        return $names;
    }
}
