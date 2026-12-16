<?php

namespace Tests\Feature\Console;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use App\Platform\Settings\PortalSettings;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\Support\PermissionCatalogFixture;
use Tests\TestCase;

final class SyncAccessTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_adds_only_new_catalog_entries_and_templates_without_touching_assignments(bool $teams): void
    {
        $source = $this->installedCatalog($teams);
        $scope = $teams ? ['team_id' => DB::table('portal_teams')->where('slug', 'default')->value('id')] : [];
        $custom = DB::table('roles')->insertGetId($scope + ['name' => 'custom-audit', 'guard_name' => 'web']);
        $member = User::factory()->create();
        DB::table('model_has_roles')->insert($scope + ['role_id' => $custom, 'model_id' => $member->id, 'model_type' => $member->getMorphClass()]);
        $directPermission = DB::table('permissions')->where('name', 'access.read')->value('id');
        DB::table('model_has_permissions')->insert($scope + ['permission_id' => $directPermission,
            'model_id' => $member->id, 'model_type' => $member->getMorphClass()]);
        $directBefore = DB::table('model_has_permissions')->get()->all();
        $foreignId = null;
        if ($teams) {
            $other = DB::table('portal_teams')->insertGetId(['name' => 'Fixture other team', 'slug' => 'other']);
            $foreignId = DB::table('roles')->insertGetId(['team_id' => $other, 'name' => 'viewer-template', 'guard_name' => 'web']);
        }
        $oldAssignments = DB::table('model_has_roles')->orderBy('role_id')->orderBy('model_id')->get()->all();
        $claims = InstallationState::query()->get()->all();
        $teamsBefore = $teams ? DB::table('portal_teams')->get()->all() : [];
        $membersBefore = $teams ? DB::table('portal_team_memberships')->get()->all() : [];

        $source->addPermission('reports.read');
        $source->catalog['roles']['viewer-template'] = ['reports.read'];
        $this->artisan('sync:access')->expectsOutputToContain('Permissions added: 1; Admin grants added: 1; templates added: 1')
            ->assertSuccessful();

        $admin = DB::table('roles')->where($scope)->where('name', 'admin')->value('id');
        $template = DB::table('roles')->where($scope)->where('name', 'viewer-template')->value('id');
        $permission = DB::table('permissions')->where('name', 'reports.read')->where('guard_name', 'web')->value('id');
        $this->assertDatabaseHas('role_has_permissions', ['role_id' => $admin, 'permission_id' => $permission]);
        $this->assertDatabaseHas('role_has_permissions', ['role_id' => $template, 'permission_id' => $permission]);
        $this->assertDatabaseMissing('role_has_permissions', ['role_id' => $custom, 'permission_id' => $permission]);
        $this->assertDatabaseMissing('model_has_roles', ['role_id' => $template]);
        $this->assertEquals($oldAssignments, DB::table('model_has_roles')->orderBy('role_id')->orderBy('model_id')->get()->all());
        $this->assertEquals($directBefore, DB::table('model_has_permissions')->get()->all());
        $this->assertEquals($claims, InstallationState::query()->get()->all());
        if ($teams) {
            $this->assertDatabaseMissing('role_has_permissions', ['role_id' => $foreignId]);
            $this->assertEquals($teamsBefore, DB::table('portal_teams')->get()->all());
            $this->assertEquals($membersBefore, DB::table('portal_team_memberships')->get()->all());
        }

        $this->artisan('sync:access')
            ->expectsOutputToContain('Permissions added: 0; Admin grants added: 0; templates added: 0')->assertSuccessful();
    }

    public function test_template_collision_and_admin_permission_removal_fail_without_partial_writes(): void
    {
        $source = $this->installedCatalog(false);
        DB::table('roles')->insert(['name' => 'existing-custom', 'guard_name' => 'web']);
        $before = DB::table('role_has_permissions')->orderBy('role_id')->orderBy('permission_id')->get()->all();

        $source->addPermission('reports.read');
        $source->catalog['roles']['existing-custom'] = ['reports.read'];
        $this->artisan('sync:access')->expectsOutputToContain('does not match its named template')->assertFailed();
        $this->assertDatabaseMissing('permissions', ['name' => 'reports.read']);
        $this->assertEquals($before, DB::table('role_has_permissions')->orderBy('role_id')->orderBy('permission_id')->get()->all());

        unset($source->catalog['roles']['existing-custom']);
        $source->catalog['permissions'] = array_values(array_diff($source->catalog['permissions'], ['activity.read']));
        $source->catalog['roles']['admin'] = $source->catalog['permissions'];
        $this->artisan('sync:access')->expectsOutputToContain('Reserved Admin grants differ')->assertFailed();
        $this->assertDatabaseMissing('permissions', ['name' => 'reports.read']);
        $this->assertEquals($before, DB::table('role_has_permissions')->orderBy('role_id')->orderBy('permission_id')->get()->all());
    }

    public function test_sync_does_not_adopt_an_assigned_custom_role_even_when_grants_match(): void
    {
        $source = $this->installedCatalog(false);
        $user = User::factory()->create();
        $role = DB::table('roles')->insertGetId(['name' => 'reviewer', 'guard_name' => 'web']);
        $assignment = ['role_id' => $role, 'model_id' => $user->getKey(), 'model_type' => $user->getMorphClass()];
        DB::table('model_has_roles')->insert($assignment);
        $source->catalog['roles']['reviewer'] = [];
        $source->addPermission('reports.read');

        $this->artisan('sync:access')->expectsOutputToContain('An assigned role cannot be adopted')->assertFailed();
        $this->assertDatabaseHas('model_has_roles', $assignment);
        $this->assertDatabaseMissing('permissions', ['name' => 'reports.read']);
    }

    public function test_rejects_unsafe_mode_or_missing_readiness_and_requires_production_force(): void
    {
        $source = $this->installedCatalog(true);
        $source->addPermission('reports.read');
        config(['permission.teams' => false]);
        $this->artisan('sync:access')->assertFailed();
        config(['permission.teams' => true]);
        $this->app->instance('env', 'production');
        $this->artisan('sync:access')->expectsOutputToContain('requires --force')->assertFailed();
        $this->app->instance('env', 'testing');
        $this->clearInstallationReadiness();
        $this->artisan('sync:access')->assertFailed();
        $this->assertDatabaseMissing('permissions', ['name' => 'reports.read']);
    }

    public function test_sync_catalogs_runs_both_syncs_and_preserves_existing_settings(): void
    {
        $source = $this->installedCatalog(true);
        $source->addPermission('reports.read');
        $this->artisan('sync:settings')->assertSuccessful();
        PortalSettings::set('role_definitions', false);
        DB::table('settings')->where('group', 'access')->where('name', 'role_assignments')->delete();

        $this->artisan('sync:catalogs')
            ->expectsOutputToContain('Permissions added: 1')
            ->expectsOutputToContain('Added 1 missing portal setting(s)')
            ->assertSuccessful();

        $this->assertDatabaseHas('permissions', ['name' => 'reports.read']);
        $this->assertFalse(PortalSettings::values()['role_definitions']);
        $this->assertSame(3, DB::table('settings')->where('group', '!=', '_installation')->count());
        $this->artisan('sync:catalogs')->expectsOutputToContain('Permissions added: 0')
            ->expectsOutputToContain('Added 0 missing portal setting(s)')->assertSuccessful();
    }

    public function test_sync_catalogs_stops_on_uninstalled_access_and_requires_force_in_production(): void
    {
        $this->migratePermissionSchema();
        $this->artisan('sync:catalogs')->assertFailed();
        $this->assertSame(0, DB::table('settings')->where('group', '!=', '_installation')->count());

        $this->app->detectEnvironment(static fn (): string => 'production');
        $this->artisan('sync:catalogs')->expectsOutputToContain('production requires --force')->assertFailed();
        $this->assertSame(0, DB::table('settings')->where('group', '!=', '_installation')->count());
    }

    private function installedCatalog(bool $teams): PermissionCatalogFixture
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        InstallationState::create($teams);
        User::factory()->create(['is_admin' => true]);
        $this->seed(PermissionCatalogSeeder::class);

        $source = new PermissionCatalogFixture;
        $this->app->instance(PermissionCatalog::class, $source);

        return $source;
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'without teams' => [false]];
    }
}
