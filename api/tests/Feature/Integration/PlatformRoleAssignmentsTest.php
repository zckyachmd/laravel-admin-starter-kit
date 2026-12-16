<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class PlatformRoleAssignmentsTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_runtime_uses_exact_platform_assignment_without_team_or_user_flag(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        $super = $this->createPortalAdmin();
        $limited = User::factory()->create();
        $flagOnly = User::factory()->create(['is_admin' => true]);
        $policy = app(PortalPermissions::class);
        DB::transaction(fn () => $policy->grant($limited, PlatformRoles::APP_ADMIN));
        DB::table('users')->where('id', $super->id)->update(['is_admin' => false]);

        $this->assertTrue($policy->isSuperAdmin($super));
        foreach (PlatformRoles::grants(PlatformRoles::APP_ADMIN) as $grant) {
            $this->assertTrue($policy->allows($limited, $grant), $grant);
        }
        foreach ([PermissionCatalog::READ_USERS, PermissionCatalog::INVITE_MEMBER, PermissionCatalog::READ_AUDIT_TRAIL] as $grant) {
            $this->assertFalse($policy->allows($limited, $grant), $grant);
        }
        $this->assertFalse($policy->isSuperAdmin($limited));
        $this->assertFalse($policy->allows($flagOnly));
        $this->assertSame([$super->id, $limited->id], $policy->allowedRecipientIds([$super->id, $limited->id, $flagOnly->id], PermissionCatalog::OBSERVE_TEAMS));
        if ($teams) {
            $this->assertDatabaseMissing('team_memberships', ['user_id' => $limited->id]);
            DB::table('team_memberships')->where('user_id', $super->id)->delete();
            $this->assertTrue($policy->allows($super, PermissionCatalog::OBSERVE_TEAMS));
        }

        $appRole = PlatformRoles::registered()->where('name', PlatformRoles::APP_ADMIN)->sole();
        $appRole->givePermissionTo(PermissionCatalog::READ_USERS); // Stored grant alone may not exceed the app-admin ceiling.
        $this->assertFalse($policy->allows($limited, PermissionCatalog::READ_USERS));
        DB::table(PlatformRoles::ASSIGNMENTS)->where('user_id', $super->id)->delete();
        $this->assertFalse($policy->allows($super));
    }

    #[DataProvider('modes')]
    public function test_cutover_copies_only_previous_effective_admins_and_keeps_team_data_untouched(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        Schema::drop(PlatformRoles::ASSIGNMENTS);
        // Reconstruct the first committed legacy DDL for its resume case.
        if ($teams) {
            Schema::create(PlatformRoles::ROLES, function (Blueprint $table): void {
                $table->string('name', 32)->primary();
                $table->foreignId('role_id')->unique()->constrained('roles')->restrictOnDelete();
            });
        }
        InstallationState::create($teams);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $scope = [];
        if ($teams) {
            $scope['team_id'] = DB::table('teams')->insertGetId(['slug' => 'default', 'name' => 'Default']);
        }

        $grant = Role::query()->create($scope + ['name' => 'admin', 'guard_name' => 'web']);
        $extra = Role::query()->create($scope + ['name' => 'extra', 'guard_name' => 'web']);
        foreach (PermissionCatalog::configured()['roles']['admin'] as $permission) {
            $grant->givePermissionTo(Permission::findOrCreate($permission, 'web'));
        }
        $allowed = User::factory()->create(['is_admin' => true]);
        $disabled = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $flagOnly = User::factory()->create(['is_admin' => true]);
        $mixed = User::factory()->create(['is_admin' => true]);
        foreach ([$allowed, $disabled, $mixed] as $account) {
            DB::table('model_has_roles')->insert($scope + ['model_type' => $account->getMorphClass(), 'model_id' => $account->id, 'role_id' => $grant->id]);
            if ($teams) {
                DB::table('team_memberships')->insert($scope + ['user_id' => $account->id]);
            }
        }
        DB::table('model_has_roles')->insert($scope + ['model_type' => $mixed->getMorphClass(), 'model_id' => $mixed->id, 'role_id' => $extra->id]);

        $migration = require database_path('legacy-migrations/2026_12_16_000064_create_platform_role_assignments.php');
        $migration->up();
        $registry = DB::table(PlatformRoles::ROLES)->orderBy('name')->get()->all();
        $migration->up(); // Backfill committed before the framework recorded the migration ledger.
        $this->assertEquals($registry, DB::table(PlatformRoles::ROLES)->orderBy('name')->get()->all());
        $this->assertDatabaseCount(PlatformRoles::ASSIGNMENTS, 1);
        $this->assertDatabaseHas(PlatformRoles::ASSIGNMENTS, ['user_id' => $allowed->id]);
        $this->assertDatabaseMissing(PlatformRoles::ASSIGNMENTS, ['user_id' => $flagOnly->id]);
        $limited = User::factory()->create();
        $policy = app(PortalPermissions::class);
        DB::transaction(fn () => $policy->grant($limited, PlatformRoles::APP_ADMIN));
        $before = DB::table(PlatformRoles::ASSIGNMENTS)->orderBy('user_id')->get()->all();
        $retire = require database_path('legacy-migrations/2026_12_16_000066_retire_platform_role_registry.php');
        $retire->up();
        $retire->up();
        $this->assertEquals($before, DB::table(PlatformRoles::ASSIGNMENTS)->orderBy('user_id')->get()->all());
        $this->assertFalse(Schema::hasTable(PlatformRoles::ROLES));
        $this->assertTrue($policy->isSuperAdmin($allowed));
        $this->assertTrue($policy->allows($limited, PermissionCatalog::READ_DIAGNOSTICS));
        $this->assertFalse($policy->allows($limited, PermissionCatalog::READ_USERS));
        $this->assertDatabaseCount('model_has_roles', 4);
        if ($teams) {
            $this->assertDatabaseCount('team_memberships', 3);
        }
    }

    public function test_cutover_refuses_an_unreadable_marker_without_deleting_target_rows(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        InstallationState::query()->update(['locked' => false]);
        $migration = require database_path('legacy-migrations/2026_12_16_000064_create_platform_role_assignments.php');

        try {
            $migration->up();
            $this->fail('Expected unreadable installation state to stop the migration.');
        } catch (DomainException $failure) {
            $this->assertSame('The existing installation state could not be read.', $failure->getMessage());
        }

        $this->assertDatabaseHas(PlatformRoles::ASSIGNMENTS, ['user_id' => $admin->id]);
        $this->assertFalse(Schema::hasTable(PlatformRoles::ROLES));
    }

    public static function modes(): array
    {
        return ['teams' => [true], 'teams off' => [false]];
    }
}
