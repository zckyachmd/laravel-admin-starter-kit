<?php

namespace App\Auth\Access;

use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

class PermissionCatalog
{
    /** @return array{permissions: list<string>, roles: array<string, list<string>>} */
    public static function configured(): array
    {
        return self::validate(app(self::class)->definitions());
    }

    /**
     * @param  array<array-key, mixed>  $definition
     * @return array{permissions: list<string>, roles: array<string, list<string>>}
     */
    private static function validate(array $definition): array
    {
        $permissions = $definition['permissions'] ?? null;
        $roles = $definition['roles'] ?? null;

        if (! self::isNameList($permissions) || ! in_array('portal.access', $permissions, true)
            || ! is_array($roles) || ! isset($roles['admin'], $roles['member'])
            || $roles['member'] !== []) {
            throw new DomainException('The portal catalog requires named permissions and the reserved Admin and empty Member templates.');
        }

        foreach ($roles as $name => $grants) {
            if (! self::isName($name) || ! self::isNameList($grants) || array_diff($grants, $permissions) !== []) {
                throw new DomainException('The portal catalog contains an invalid role or an unknown permission.');
            }
        }

        if (array_diff($permissions, $roles['admin']) !== []) {
            throw new DomainException('The reserved Admin template must hold the complete portal permission catalog.');
        }

        return ['permissions' => $permissions, 'roles' => $roles];
    }

    /** @return array{permissions: list<string>, roles: array<string, list<string>>} */
    protected function definitions(): array
    {
        $permissions = [
            'portal.access', 'account.manage-own', 'users.read', 'users.export',
            'users.import', 'users.change-member-status', 'users.invite-member',
            'access.read', 'activity.read', 'diagnostics.read',
        ];

        return [
            'permissions' => $permissions,
            'roles' => ['admin' => $permissions, 'member' => []],
        ];
    }

    /** @return array{permissions_added: int, admin_grants_added: int, templates_added: int} */
    public function sync(): array
    {
        $catalog = self::validate($this->definitions());
        $teams = config('permission.teams');
        $teamKey = config('permission.column_names.team_foreign_key');
        $roleTable = config('permission.table_names.roles');
        $rolePivot = config('permission.table_names.model_has_roles');

        if (! is_bool($teams) || ! is_string($teamKey) || ! is_string($roleTable) || ! is_string($rolePivot)
            || ! Schema::hasTable('first_admin_claims') || ! Schema::hasColumn('first_admin_claims', 'permission_catalog_ready_at')
            || ! Schema::hasTable($roleTable) || ! Schema::hasTable($rolePivot)
            || Schema::hasColumn($rolePivot, $teamKey) !== $teams
            || Schema::hasColumn($roleTable, $teamKey) !== ($teams || config('permission.testing') === true)) {
            throw new DomainException('Restore the original installed teams configuration and migrate before syncing definitions.');
        }

        $result = DB::transaction(function () use ($catalog, $teams, $teamKey): array {
            $claim = DB::table('first_admin_claims')->where('id', 1)->lockForUpdate()
                ->first(['permission_teams', 'permission_catalog_ready_at']);

            if ($claim?->permission_catalog_ready_at === null
                || ! in_array($claim->permission_teams, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
                throw new DomainException('Reconcile the installed permission catalog and keep its original teams mode before syncing.');
            }

            $scope = [];
            if ($teams) {
                $teamId = DB::table('portal_teams')->where('slug', 'default')->value('id');
                if (! is_numeric($teamId)) {
                    throw new DomainException('The installed default portal team is unavailable; no team was created.');
                }
                $scope[$teamKey] = (int) $teamId;
            }

            $roles = Role::query()->where($scope)->where('guard_name', 'web')
                ->whereIn('name', array_keys($catalog['roles']))->lockForUpdate()->with('permissions')->get()->keyBy('name');
            $admin = $roles->get('admin');
            $member = $roles->get('member');

            if ($admin === null || $member === null || $member->permissions->isNotEmpty()) {
                throw new DomainException('Reserved roles do not match the installed policy; no permissions were changed.');
            }

            $adminGrants = $this->grants($admin);
            $storedPermissions = Permission::query()->where('guard_name', 'web')->whereIn('name', $catalog['permissions'])
                ->get()->toBase()->keyBy('name');
            $newPermissions = array_diff($catalog['permissions'], $storedPermissions->keys()->all());
            $adminAdditions = array_diff($catalog['roles']['admin'], $adminGrants);

            if (! in_array('portal.access', $adminGrants, true) || array_diff($adminGrants, $catalog['roles']['admin']) !== []
                || array_diff($adminAdditions, $newPermissions) !== []) {
                throw new DomainException('Reserved Admin grants differ from the catalog beyond additive new permissions; no grants were changed.');
            }

            // Existing named templates could already be assigned or pre-date their catalog declaration.
            // A name match alone is therefore never ownership or permission to overwrite.
            foreach ($roles as $name => $role) {
                if ($name === 'admin' || $name === 'member') {
                    continue;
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

    /** @phpstan-assert-if-true list<string> $values */
    private static function isNameList(mixed $values): bool
    {
        if (! is_array($values) || ! array_is_list($values)) {
            return false;
        }

        foreach ($values as $value) {
            if (! self::isName($value)) {
                return false;
            }
        }

        return count(array_unique($values)) === count($values);
    }

    private static function isName(mixed $value): bool
    {
        return is_string($value) && strlen($value) <= 96
            && preg_match('/\A[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*\z/D', $value) === 1;
    }
}
