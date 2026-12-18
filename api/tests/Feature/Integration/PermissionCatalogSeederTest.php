<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\Support\PermissionCatalogFixture;
use Tests\TestCase;

class PermissionCatalogSeederTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_reconciliation_rolls_back_if_the_only_admin_has_a_conflicting_assignment(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        InstallationState::create($teams);
        $admin = User::factory()->create(['is_admin' => true]);
        $scope = $teams ? ['team_id' => $this->insertTeamFixture(['slug' => 'default', 'name' => 'Default'])] : [];
        $oldRole = DB::table('roles')->insertGetId($scope + ['name' => 'reviewer', 'guard_name' => 'web']);
        $assignment = $scope + ['role_id' => $oldRole, 'model_id' => $admin->id, 'model_type' => $admin->getMorphClass()];
        DB::table('model_has_roles')->insert($assignment);

        try {
            $this->seed(PermissionCatalogSeeder::class);
            $this->fail('Expected reconciliation to stop without an effective Admin.');
        } catch (LogicException $exception) {
            $this->assertSame('Platform access must retain an enabled Super Admin with a password.', $exception->getMessage());
        }

        $this->assertSame(null, InstallationState::read()?->permission_catalog_ready_at);
        $this->assertDatabaseMissing('roles', ['name' => 'admin']);
        $this->assertDatabaseHas('model_has_roles', $assignment);
        $this->assertDatabaseCount('model_has_roles', 1);
    }

    #[DataProvider('modes')]
    public function test_snapshot_preserves_legacy_roles_and_statuses_in_both_schema_variants(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        InstallationState::create($teams);

        $admin = User::factory()->create(['is_admin' => true]);
        $disabledAdmin = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $member = User::factory()->create();
        $disabledMember = User::factory()->create(['is_disabled' => true, 'requires_setup' => true]);
        $before = User::query()->orderBy('id')->get()->map->getAttributes()->all();

        $this->seed(PermissionCatalogSeeder::class);
        $this->seed(PermissionCatalogSeeder::class);

        $this->assertDatabaseCount('roles', 3);
        $this->assertDatabaseCount('permissions', 15);
        $this->assertDatabaseCount('model_has_roles', 2);
        $this->assertDatabaseCount('model_has_permissions', 0);
        $this->assertDatabaseCount('role_has_permissions', 32);
        $this->assertSame(['super-admin'], DB::table('role_has_permissions as grants')
            ->join('roles', 'roles.id', '=', 'grants.role_id')
            ->join('permissions', 'permissions.id', '=', 'grants.permission_id')
            ->where('permissions.name', 'teams.create')->pluck('roles.name')->all());
        $this->assertDatabaseCount('platform_role_assignments', 1);
        $roleId = DB::table('roles')->where('name', 'admin')->where('guard_name', 'web')->value('id');
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $admin->id, 'role_id' => $roleId]);
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $disabledAdmin->id, 'role_id' => $roleId]);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $member->id]);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $disabledMember->id]);
        $this->assertSame($before, User::query()->orderBy('id')->get()->map->getAttributes()->all());

        $this->assertTrue(Gate::forUser($admin)->allows('access-admin'));
        $this->assertFalse(Gate::forUser($disabledAdmin)->allows('access-admin'));
        $this->assertFalse(Gate::forUser($member)->allows('access-admin'));
        $this->assertFalse(Gate::forUser($admin)->allows('portal.access'));

        if ($teams) {
            $this->assertDatabaseCount('teams', 1);
            $this->assertDatabaseCount('team_memberships', 4);
            $team = DB::table('teams')->where('slug', 'default')->value('id');
            $this->assertSame(2, DB::table('model_has_roles')->where('team_id', $team)->count());
        } else {
            $this->assertFalse(Schema::hasTable('teams'));
            $this->assertFalse(Schema::hasColumn('model_has_roles', 'team_id'));
        }
    }

    public function test_derived_templates_are_seeded_without_being_assigned_or_overwritten(): void
    {
        $this->migratePermissionSchema();
        InstallationState::create(true);
        $admin = User::factory()->create(['is_admin' => true]);
        $source = new PermissionCatalogFixture;
        $source->catalog['roles']['operator'] = ['diagnostics.read'];
        $this->app->instance(PermissionCatalog::class, $source);

        $this->seed(PermissionCatalogSeeder::class);

        $roleId = DB::table('roles')->where('name', 'operator')->value('id');
        $initialGrant = DB::table('role_has_permissions')->where('role_id', $roleId)->value('permission_id');
        $this->assertNotNull($initialGrant);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $admin->id, 'role_id' => $roleId]);

        $source->catalog['roles']['operator'] = ['activity.read'];
        $this->seed(PermissionCatalogSeeder::class);
        $this->assertSame($initialGrant, DB::table('role_has_permissions')->where('role_id', $roleId)->value('permission_id'));
    }

    public function test_reconciliation_without_an_enabled_complete_admin_writes_no_catalog(): void
    {
        $this->migratePermissionSchema();
        InstallationState::create(true);
        User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        User::factory()->create(['is_admin' => true, 'requires_setup' => true]);

        try {
            $this->seed(PermissionCatalogSeeder::class);
            $this->fail('Reconciliation required a complete Admin.');
        } catch (LogicException $exception) {
            $this->assertStringContainsString('enabled, setup-complete Admin', $exception->getMessage());
        }

        $this->assertDatabaseCount('roles', 0);
        $this->assertDatabaseCount('teams', 0);
        $this->assertNull(InstallationState::read()?->permission_catalog_ready_at);
    }

    #[DataProvider('modes')]
    public function test_platform_initialization_refuses_an_unprovisioned_flag_and_mismatched_existing_assignments(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        InstallationState::create($teams);
        $admin = User::factory()->create(['is_admin' => true]);
        $this->seed(PermissionCatalogSeeder::class);
        $flagOnly = User::factory()->create(['is_admin' => true]);

        $assignments = DB::table(PlatformRoles::ASSIGNMENTS);
        $roleId = $assignments->where('user_id', $admin->id)->value('role_id');
        DB::table(PlatformRoles::ASSIGNMENTS)->where('user_id', $admin->id)->update(['user_id' => $flagOnly->id]);

        try {
            PlatformRoles::initializeFromProvisionedAdmin($teams);
            $this->fail('Existing platform assignments must match provisioned accounts.');
        } catch (LogicException $exception) {
            $this->assertStringContainsString('no rows were changed', $exception->getMessage());
        }
        $this->assertDatabaseHas(PlatformRoles::ASSIGNMENTS, ['user_id' => $flagOnly->id, 'role_id' => $roleId]);
        $this->assertDatabaseMissing(PlatformRoles::ASSIGNMENTS, ['user_id' => $admin->id]);

        DB::table('model_has_roles')->where('model_id', $admin->id)->delete();
        $this->expectExceptionMessage('Platform access must retain an enabled Super Admin with a password.');
        PlatformRoles::initializeFromProvisionedAdmin($teams);
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['with teams' => [true], 'without teams' => [false]];
    }
}
