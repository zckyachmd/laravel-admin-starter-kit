<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\RequireExpectedAccount;
use App\Http\Middleware\RequireXsrfToken;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Development\LocalUsersDemo;
use App\Platform\Installation\InstallationState;
use Database\Seeders\DemoSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class UsersDemoSeederTest extends TestCase
{
    use FreshPermissionSchema;

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, static function ($app): void {
            $app['config']->set(['permission.teams' => true, 'auth.access.team_workspace_enabled' => true,
                'app.url' => 'http://localhost',
            ]);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_default_seeder_reconciles_catalog_without_any_demo_fixtures(): void
    {
        $this->migratePermissionSchema();
        $admin = User::factory()->create(['is_admin' => true]);
        InstallationState::create(true);

        $this->seed();

        $this->assertNotNull(InstallationState::read()?->permission_catalog_ready_at);
        $this->assertTrue(app(PortalPermissions::class)->isSuperAdmin($admin));
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('teams', 1);
        $this->assertDatabaseMissing('audit_log', ['log_name' => LocalUsersDemo::HISTORY_LOG]);
    }

    public function test_local_fixtures_are_scoped_and_reseeding_does_not_change_existing_users(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $adminRoles = DB::table('model_has_roles')->where('model_id', $admin->id)->count();
        $this->seed(DemoSeeder::class);

        $nadia = $this->fixture('nadia');
        $rafi = $this->fixture('rafi');
        $withoutTeam = $this->fixture('without-team');
        $disabled = $this->fixture('disabled');
        $operations = Team::query()->where('slug', 'users-demo-operations')->sole();
        $support = Team::query()->where('slug', 'users-demo-support')->sole();
        $default = Team::query()->where('slug', 'default')->sole();
        $permissions = app(TeamPermissions::class);
        $portal = app(PortalPermissions::class);

        $this->assertTrue(Hash::check('password', $nadia->getAuthPassword()));
        $this->assertNotNull($nadia->email_verified_at);
        $this->assertNull($rafi->email_verified_at);
        $this->assertTrue($permissions->allows($nadia, $operations->id));
        $this->assertTrue($permissions->allows($nadia, $support->id, PermissionCatalog::MANAGE_OWN_ACCOUNT));
        $this->assertTrue($permissions->allows($rafi, $default->id));
        $this->assertFalse($permissions->allows($rafi, $support->id));
        $this->assertFalse($permissions->allows($nadia, $operations->id, PermissionCatalog::READ_USERS));
        $this->assertFalse($permissions->allowsInAnyTeam($withoutTeam, PermissionCatalog::ACCESS));
        $this->assertTrue($disabled->is_disabled);
        $this->assertFalse($portal->hasPlatformRole($nadia));
        $this->assertFalse($nadia->is_admin);
        $this->assertFalse($nadia->passkeys()->exists());
        $this->assertNull($nadia->two_factor_confirmed_at);
        $this->assertSame(2, DB::table('model_has_roles')->where('model_id', $nadia->id)->where('team_id', $operations->id)->count());
        $this->assertSame($adminRoles, DB::table('model_has_roles')->where('model_id', $admin->id)->count());
        $this->assertSame(0, $nadia->status_revision);

        $nadia->forceFill(['password' => 'changed-by-tester'])->saveOrFail();
        $this->seed(DemoSeeder::class);
        $this->assertTrue(Hash::check('changed-by-tester', $nadia->refresh()->getAuthPassword()));
        $this->assertDatabaseCount('users', 8);
        $this->assertDatabaseCount('teams', 5);
        $this->assertSame(13, DB::table('audit_log')->where('log_name', LocalUsersDemo::HISTORY_LOG)->count());
    }

    public function test_access_cohort_adds_scoped_roles_to_an_existing_demo_install_without_touching_it(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $this->seed(DemoSeeder::class);

        // Reproduce the previous version, which had only the five original fixtures.
        $accessUsers = User::query()->whereIn('email', ['alya-access@users-demo.example.test', 'bima-access@users-demo.example.test'])->pluck('id');
        $accessTeams = Team::query()->whereIn('slug', ['users-demo-editorial', 'users-demo-projects'])->pluck('id');
        $accessRoles = Role::query()->whereIn('team_id', $accessTeams)->pluck('id');
        DB::table('audit_log')->whereIn('subject_id', $accessUsers)->delete();
        DB::table('model_has_roles')->whereIn('role_id', $accessRoles)->delete();
        DB::table('role_has_permissions')->whereIn('role_id', $accessRoles)->delete();
        DB::table('team_memberships')->whereIn('team_id', $accessTeams)->delete();
        Role::query()->whereIn('id', $accessRoles)->delete();
        Team::query()->whereIn('id', $accessTeams)->delete();
        User::query()->whereIn('id', $accessUsers)->delete();

        $nadia = $this->fixture('nadia');
        $nadia->forceFill(['password' => 'changed-before-new-fixtures'])->saveOrFail();
        $oldAccounts = DB::table('users')->orderBy('id')->get()->keyBy('id');
        $oldTeams = DB::table('teams')->orderBy('id')->get()->keyBy('id');
        $oldHistory = DB::table('audit_log')->orderBy('id')->get()->keyBy('id');
        $this->seed(DemoSeeder::class);
        $this->seed(DemoSeeder::class);

        foreach (['users' => $oldAccounts, 'teams' => $oldTeams, 'audit_log' => $oldHistory] as $table => $oldRows) {
            $this->assertEquals($oldRows, DB::table($table)->whereIn('id', $oldRows->keys())->orderBy('id')->get()->keyBy('id'));
        }

        $alya = $this->fixture('alya-access');
        $bima = $this->fixture('bima-access');
        $editorial = Team::query()->where('slug', 'users-demo-editorial')->sole();
        $projects = Team::query()->where('slug', 'users-demo-projects')->sole();
        $permissions = app(TeamPermissions::class);
        $this->assertSame(2, Role::query()->where('name', 'demo-contributor')->whereIn('team_id', [$editorial->id, $projects->id])->count());
        $this->assertTrue($permissions->allows($alya, $editorial->id, PermissionCatalog::MANAGE_OWN_ACCOUNT));
        $this->assertTrue($permissions->allows($alya, $projects->id));
        $this->assertFalse($permissions->allows($alya, $projects->id, PermissionCatalog::MANAGE_OWN_ACCOUNT));
        $this->assertFalse($permissions->allows($alya, $editorial->id, PermissionCatalog::READ_USERS));
        $this->assertFalse($permissions->allows($alya, $editorial->id, PermissionCatalog::CHANGE_MEMBER_STATUS));
        $this->assertFalse(app(PortalPermissions::class)->hasPlatformRole($alya));
        $this->assertTrue($bima->teams()->whereKey($projects->id)->exists());
        $this->assertFalse($permissions->allowsInAnyTeam($bima, PermissionCatalog::ACCESS));
        $this->assertDatabaseCount('users', 8);
        $this->assertDatabaseCount('teams', 5);
    }

    public function test_conflicting_new_access_cohort_rolls_back_initial_base_provisioning(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $collision = User::factory()->create(['email' => 'alya-access@users-demo.example.test']);

        try {
            $this->seed(DemoSeeder::class);
            $this->fail('Expected the partial access fixture collision to abort seeding.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('partially occupied', $exception->getMessage());
        }

        $this->assertDatabaseCount('users', 2);
        $this->assertDatabaseCount('teams', 1);
        $this->assertFalse($collision->teams()->exists());
        $this->assertDatabaseMissing('audit_log', ['log_name' => LocalUsersDemo::HISTORY_LOG]);
    }

    public function test_fixtures_can_use_normal_password_sign_in_but_not_instance_admin_endpoints(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $this->seed(DemoSeeder::class);

        $this->postJson('/api/v1/auth/login', ['email' => $this->fixture('disabled')->email, 'password' => 'password'])
            ->assertUnprocessable();
        $this->postJson('/api/v1/auth/login', ['email' => $this->fixture('nadia')->email, 'password' => 'password'])
            ->assertOk();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.id', $this->fixture('nadia')->public_id);
        $this->getJson('/api/v1/users')->assertForbidden();
        $this->getJson('/api/v1/users/status-history?user_id='.$this->fixture('nadia')->public_id)->assertForbidden();
    }

    public function test_partial_namespace_collision_never_adopts_existing_accounts(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $collision = User::factory()->create(['email' => 'nadia@users-demo.example.test', 'password' => 'not-a-demo-password']);
        try {
            $this->seed(DemoSeeder::class);
            $this->fail('Expected the seeder to refuse the collision.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('partially occupied', $exception->getMessage());
        }
        $this->assertTrue(Hash::check('not-a-demo-password', $collision->refresh()->getAuthPassword()));
        $this->assertFalse($collision->teams()->exists());
        $this->assertDatabaseCount('teams', 1);
    }

    public function test_existing_reserved_default_team_role_is_not_modified(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $default = Team::query()->where('slug', 'default')->sole();
        $existing = Role::query()->create(['team_id' => $default->id, 'guard_name' => 'web', 'name' => 'users-demo-member']);
        $existing->givePermissionTo(PermissionCatalog::READ_USERS);

        try {
            $this->seed(DemoSeeder::class);
            $this->fail('Expected the seeder to refuse the existing role.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('reserved Users demo role already exists', $exception->getMessage());
        }
        $this->assertSame([PermissionCatalog::READ_USERS], $existing->refresh()->permissions->pluck('name')->all());
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('teams', 1);
    }

    public function test_public_origin_is_refused_before_writes(): void
    {
        config(['app.url' => 'https://preview.example.test']);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('loopback APP_URL');
        $this->seed(DemoSeeder::class);
    }

    public function test_production_is_refused_even_with_loopback_configuration(): void
    {
        app()->instance('env', 'production');
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('local/testing console');
        app(DemoSeeder::class)->run();
    }

    public function test_database_url_cannot_override_local_host_guard(): void
    {
        config(['database.default' => 'pgsql', 'database.connections.pgsql.host' => 'localhost',
            'database.connections.pgsql.url' => 'pgsql://demo:demo@db.example.test:5432/remote_demo',
        ]);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('nonlocal database');
        app(DemoSeeder::class)->run();
    }

    public function test_synthetic_history_is_labeled_scoped_idempotent_and_never_replaces_real_history(): void
    {
        config(['session.driver' => 'database', 'session.connection' => null, 'session.table' => 'sessions']);
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $this->seed(DemoSeeder::class);
        // Simulate an existing installation seeded before demo history was bundled.
        DB::table('audit_log')->where('log_name', LocalUsersDemo::HISTORY_LOG)->delete();
        $nadia = $this->fixture('nadia');
        $rafi = $this->fixture('rafi');
        $disabled = $this->fixture('disabled');
        $unrelated = User::factory()->create(['email' => 'different@users-demo.example.test']);
        $this->withoutMiddleware([RequireXsrfToken::class, RequireExpectedAccount::class])->actingAs($admin);
        $this->patchJson('/api/v1/users/'.$nadia->public_id.'/status', ['is_disabled' => true, 'status_revision' => 0,
            'reason' => 'policy', 'reason_detail' => 'Actual admin change for regression coverage.'])->assertOk();
        $previous = DB::table('users')->orderBy('id')->get();
        $sessions = DB::table('sessions')->orderBy('id')->get();
        $this->seed(DemoSeeder::class);
        $this->seed(DemoSeeder::class);
        $this->assertEquals($previous, DB::table('users')->orderBy('id')->get());
        $this->assertEquals($sessions, DB::table('sessions')->orderBy('id')->get());

        $this->assertDatabaseMissing('audit_log', ['subject_id' => $unrelated->id, 'log_name' => LocalUsersDemo::HISTORY_LOG]);
        $this->assertDatabaseMissing('audit_log', ['subject_id' => $nadia->id, 'log_name' => LocalUsersDemo::HISTORY_LOG]);
        $this->assertFalse(DB::table('audit_log')->where('log_name', LocalUsersDemo::HISTORY_LOG)->whereNotNull('causer_id')->exists());
        $history = fn (User $user): string => '/api/v1/users/status-history?user_id='.$user->public_id;
        $this->getJson($history($nadia))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.actor_name', $admin->name);
        $this->getJson($history($rafi))->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.actor_name', 'System · QA demo fixture')
            ->assertJsonPath('data.0.reason_detail', '[QA demo fixture] Example account reactivation.')
            ->assertJsonPath('data.0.new_is_disabled', false)
            ->assertJsonPath('data.1.new_is_disabled', true);
        $this->getJson($history($disabled))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.new_is_disabled', true);
        config(['app.url' => 'https://preview.example.test']);
        $this->getJson($history($rafi))->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_history_requires_the_exact_demo_users_cohort(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $this->seed(DemoSeeder::class);
        DB::table('audit_log')->where('log_name', LocalUsersDemo::HISTORY_LOG)->delete();
        $this->fixture('without-team')->delete();

        try {
            $this->seed(DemoSeeder::class);
            $this->fail('Expected a partially occupied cohort to abort seeding.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('partially occupied', $exception->getMessage());
        }
        $this->assertDatabaseCount('users', 7);
        $this->assertDatabaseMissing('audit_log', ['log_name' => LocalUsersDemo::HISTORY_LOG]);
    }

    private function fixture(string $key): User
    {
        return User::query()->where('email', $key.'@users-demo.example.test')->sole();
    }
}
