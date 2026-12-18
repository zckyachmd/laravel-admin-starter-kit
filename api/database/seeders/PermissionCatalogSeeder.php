<?php

namespace Database\Seeders;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationDefaults;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use LogicException;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

final class PermissionCatalogSeeder extends Seeder
{
    private const GUARD = 'web';

    public function run(): void
    {
        $catalog = PermissionCatalog::configured();
        $teams = config('permission.teams');
        $installed = InstallationState::read()?->permission_teams;
        if (! is_bool($teams) || ! in_array($installed, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
            throw new LogicException('The permission catalog requires the original installed teams mode.');
        }

        $rolePivot = config('permission.table_names.model_has_roles');
        if (! Schema::hasTable($rolePivot) || Schema::hasColumn($rolePivot, config('permission.column_names.team_foreign_key')) !== $teams) {
            throw new LogicException('Restore the configured teams schema before seeding the permission catalog.');
        }

        $registrar = app(PermissionRegistrar::class);
        $registrar->forgetCachedPermissions();

        try {
            DB::transaction(function () use ($teams, $catalog): void {
                $claim = InstallationState::read(lock: true);
                if ($claim?->permission_catalog_ready_at !== null) {
                    return; // Reinstall must not regrant removed roles or permissions.
                }

                $eligibleAdmins = User::query()->where('is_admin', true)->where('is_disabled', false)->where('requires_setup', false)
                    ->whereNotNull('password');
                if (! (clone $eligibleAdmins)->lockForUpdate()->first(['id'])) {
                    throw new LogicException('Reconciliation requires an enabled, setup-complete Admin.');
                }

                $scope = [];
                if ($teams) {
                    if (! DB::table('teams')->where('slug', 'default')->exists()) {
                        DB::table('teams')->insertOrIgnore([
                            'public_id' => (string) Str::uuid7(), 'slug' => 'default', 'name' => InstallationDefaults::teamName(), 'created_at' => now(), 'updated_at' => now(),
                        ]);
                    }
                    $teamId = DB::table('teams')->where('slug', 'default')->value('id');
                    if (! is_numeric($teamId)) {
                        throw new LogicException('The default team could not be initialized.');
                    }
                    $scope[(string) config('permission.column_names.team_foreign_key')] = (int) $teamId;
                }

                $admin = Role::query()->firstOrCreate($scope + ['name' => 'admin', 'guard_name' => self::GUARD]);
                $permissions = collect($catalog['permissions'])
                    ->mapWithKeys(fn (string $name): array => [$name => Permission::findOrCreate($name, self::GUARD)]);
                $admin->syncPermissions($permissions->only($catalog['roles']['admin'])->values());

                foreach ($catalog['roles'] as $name => $names) {
                    if ($name === 'admin') {
                        continue;
                    }

                    $role = Role::query()->firstOrCreate($scope + ['name' => $name, 'guard_name' => self::GUARD]);
                    if ($role->wasRecentlyCreated) {
                        $role->syncPermissions($permissions->only($names)->values());
                    }
                }

                $roles = DB::table(config('permission.table_names.model_has_roles'));
                $roleKey = config('permission.column_names.role_pivot_key') ?? 'role_id';
                $modelKey = config('permission.column_names.model_morph_key');
                $type = (new User)->getMorphClass();

                // This is a snapshot of legacy role flags, not an authorization source or role editor.
                foreach (User::query()->orderBy('id')->lockForUpdate()->lazyById() as $user) {
                    $identity = $scope + [$modelKey => $user->getKey(), 'model_type' => $type];
                    $entry = $identity + [$roleKey => $admin->getKey()];
                    if ($user->is_admin) {
                        (clone $roles)->insertOrIgnore($entry);
                    } else {
                        (clone $roles)->where($entry)->delete();
                    }
                    if ($scope !== []) {
                        DB::table('team_memberships')->insertOrIgnore([
                            'team_id' => current($scope), 'user_id' => $user->getKey(),
                        ]);
                    }
                }
                PlatformRoles::initializeFromProvisionedAdmin($teams);
                InstallationState::markCatalogReady(now('UTC')->toDateTimeString());

                // Readiness and effective admission must commit together.
                $access = app(PortalPermissions::class);
                foreach ($eligibleAdmins->lazyById() as $candidate) {
                    if ($access->allows($candidate)) {
                        return;
                    }
                }

                throw new LogicException('Reconciliation did not leave an Admin with effective Portal access.');
            });
        } finally {
            $registrar->forgetCachedPermissions();
        }
    }
}
