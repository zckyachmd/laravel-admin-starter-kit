<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\Support\LegacyAuditSchema;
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
        $scope = $teams ? ['team_id' => DB::table('teams')->insertGetId(['slug' => 'default', 'name' => 'Default'])] : [];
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
        $this->assertDatabaseCount('permissions', 11);
        $this->assertDatabaseCount('model_has_roles', 2);
        $this->assertDatabaseCount('model_has_permissions', 0);
        $this->assertDatabaseCount('role_has_permissions', 25);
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

    #[DataProvider('modes')]
    public function test_upgrade_only_removes_the_old_default_member_role(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        InstallationState::create($teams);
        User::factory()->create(['is_admin' => true]);
        $user = User::factory()->create(['is_disabled' => true, 'requires_setup' => true]);
        $before = $user->refresh()->getAttributes();
        $this->seed(PermissionCatalogSeeder::class);

        $scope = $teams ? ['team_id' => DB::table('teams')->where('slug', 'default')->value('id')] : [];
        $member = DB::table('roles')->insertGetId($scope + ['name' => 'member', 'guard_name' => 'web']);
        $custom = DB::table('roles')->insertGetId($scope + ['name' => 'reviewer', 'guard_name' => 'web']);
        $identity = $scope + ['model_id' => $user->id, 'model_type' => $user->getMorphClass()];
        DB::table('model_has_roles')->insert([
            $identity + ['role_id' => $member],
            $identity + ['role_id' => $custom],
        ]);

        if ($teams) {
            $otherTeam = DB::table('teams')->insertGetId(['slug' => 'other', 'name' => 'Other team']);
            $otherMember = DB::table('roles')->insertGetId(['team_id' => $otherTeam, 'name' => 'member', 'guard_name' => 'web']);
        }

        LegacyAuditSchema::create('portal_role_definition_audits', 'portal_role_assignment_audits');
        Schema::create('first_admin_claims', static function ($table): void {
            $table->unsignedInteger('id')->primary();
        });
        DB::table('first_admin_claims')->insert(['id' => 1]);
        $migration = require database_path('legacy-migrations/2026_12_15_000013_remove_reserved_member_role.php');
        $rename = require database_path('legacy-migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        $migration->up();
        $migration->up();
        $rename->up();

        $this->assertDatabaseMissing('roles', ['id' => $member]);
        $this->assertDatabaseMissing('model_has_roles', ['role_id' => $member]);
        $this->assertDatabaseHas('model_has_roles', $identity + ['role_id' => $custom]);
        $this->assertTrue($before === $user->refresh()->getAttributes(), 'The migration must leave the account record unchanged.');

        if ($teams) {
            $this->assertDatabaseHas('roles', ['id' => $otherMember, 'name' => 'member']);
            $this->assertDatabaseHas('team_memberships', ['team_id' => $scope['team_id'], 'user_id' => $user->id]);
        }
    }

    public function test_member_retirement_preserves_a_role_with_unexpected_associations_or_audit_history(): void
    {
        config(['permission.teams' => false]);
        $this->migratePermissionSchema();
        InstallationState::create(false);
        $admin = User::factory()->create(['is_admin' => true]);
        $this->seed(PermissionCatalogSeeder::class);
        $role = DB::table('roles')->insertGetId(['name' => 'member', 'guard_name' => 'web']);
        $unexpected = ['role_id' => $role, 'model_id' => $admin->id, 'model_type' => 'unknown-fixture-type'];
        LegacyAuditSchema::create('portal_role_definition_audits', 'portal_role_assignment_audits');
        Schema::create('first_admin_claims', static function ($table): void {
            $table->unsignedInteger('id')->primary();
        });
        DB::table('first_admin_claims')->insert(['id' => 1]);
        $migration = require database_path('legacy-migrations/2026_12_15_000013_remove_reserved_member_role.php');
        DB::table('model_has_roles')->insert($unexpected);

        $reject = function () use ($migration, $role): void {
            try {
                $migration->up();
                $this->fail('Expected ambiguous Member data to be preserved.');
            } catch (\RuntimeException $exception) {
                $this->assertStringContainsString('Review its data before migrating', $exception->getMessage());
            }
            $this->assertDatabaseHas('roles', ['id' => $role]);
        };

        $reject();
        $this->assertDatabaseHas('model_has_roles', $unexpected);
        DB::table('model_has_roles')->where($unexpected)->delete();
        DB::table('portal_role_definition_audits')->insert([
            'actor_id' => $admin->id, 'role_id' => $role, 'action' => 'create',
            'new_permission_count' => 0, 'name_changed' => false,
            'permissions_changed' => false, 'created_at' => now(),
        ]);
        $reject();
        $this->assertDatabaseHas('portal_role_definition_audits', ['role_id' => $role]);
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

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['with teams' => [true], 'without teams' => [false]];
    }
}
