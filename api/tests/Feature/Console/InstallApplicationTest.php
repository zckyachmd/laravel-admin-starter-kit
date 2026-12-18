<?php

namespace Tests\Feature\Console;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use App\Platform\Installation\InstallerTerminal;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Console\CacheCommandMutex;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\PendingCommand;
use RuntimeException;
use Tests\Support\PermissionCatalogFixture;
use Tests\TestCase;

class InstallApplicationTest extends TestCase
{
    public function test_concurrent_install_exits_before_migrations_and_can_retry(): void
    {
        config(['cache.default' => 'database']);
        $this->assertFalse(Schema::hasTable('cache'));

        $command = Artisan::all()['app:install'];
        $mutex = $this->app->make(CacheCommandMutex::class)->useStore('file');
        $this->assertTrue($mutex->create($command));

        try {
            $this->artisan('app:install')
                ->expectsOutputToContain('The [app:install] command is already running.')
                ->assertExitCode(1);
            $this->assertFalse(Schema::hasTable('migrations'));
        } finally {
            $mutex->forget($command);
        }

        $this->install()->assertSuccessful();
        $this->assertDatabaseCount('users', 1);
        $this->assertSame(1, InstallationState::query()->count());
    }

    public function test_fresh_install_continues_after_a_noninteractive_attempt_and_defaults_to_no_demo(): void
    {
        config(['app.url' => 'http://localhost', 'permission.teams' => true, 'auth.access.team_workspace_enabled' => true]);

        $this->assertFalse(Schema::hasTable('users'));
        $commands = Artisan::all();
        $this->assertArrayNotHasKey('identity:provision-first-admin', $commands);
        $this->assertArrayNotHasKey('sync:catalogs', $commands);
        $this->assertArrayHasKey('sync:access', $commands);
        $this->assertArrayHasKey('sync:settings', $commands);

        $this->artisan('app:install', ['--no-interaction' => true, '--demo' => true])
            ->expectsOutputToContain('1/4  Database migrations')
            ->expectsOutputToContain('2/4  Application defaults and instance settings')
            ->expectsOutputToContain('3/4  First administrator')
            ->expectsOutputToContain('First-admin setup requires an interactive terminal or explicit --password-stdin.')
            ->expectsOutputToContain('Installation stopped at first administrator setup.')
            ->doesntExpectOutput('4/4  Access catalog')
            ->assertFailed();
        $this->assertDatabaseCount('users', 0);
        $this->assertSame(0, InstallationState::query()->count());

        $this->install()->assertSuccessful();
        $admin = User::query()->sole();
        $this->assertTrue($admin->is_admin);
        $this->assertFalse($admin->is_disabled);
        $this->assertNull($admin->username);

        $this->artisan('app:install', ['--no-interaction' => true])
            ->expectsOutputToContain('First admin was already provisioned.')
            ->expectsOutputToContain('4/4  Access catalog')
            ->expectsOutputToContain('Installation complete.')
            ->expectsOutputToContain('Apply reviewed access additions separately with sync:access.')
            ->assertSuccessful();
        $this->assertSame($admin->getAttributes(), User::query()->sole()->getAttributes());
        $this->assertSame(1, InstallationState::query()->count());
    }

    public function test_install_can_set_first_admin_username_used_at_sign_in(): void
    {
        $this->install(username: '  Setup.Admin  ')->assertSuccessful();
        $admin = User::query()->sole();
        $this->assertSame('setup.admin', $admin->username);

        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame('setup.admin', $admin->fresh()->username);
        $this->postJson('/api/v1/auth/login', [
            'username' => 'SETUP.ADMIN', 'password' => 'disposable-test-passphrase',
        ])->assertOk()->assertExactJson(['two_factor' => false]);
        $this->getJson('/api/v1/auth/session')
            ->assertOk()->assertJsonPath('data.id', $admin->public_id)->assertJsonPath('data.username', 'setup.admin');
    }

    public function test_install_rejects_an_invalid_username_before_provisioning(): void
    {
        $this->artisan('app:install')
            ->expectsQuestion('Admin name', 'Fixture Admin')
            ->expectsQuestion('Admin email', 'admin@example.test')
            ->expectsQuestion('Admin username (optional)', 'bad@example.test')
            ->expectsOutputToContain('Invalid username.')
            ->assertFailed();
        $this->assertDatabaseCount('users', 0);
        $this->assertSame(0, InstallationState::query()->count());
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_default_install_persists_teams_mode_and_refuses_a_different_reinstall(): void
    {
        $this->assertTrue(config('permission.teams'));
        $this->install()->assertSuccessful();
        $this->assertSame(true, InstallationState::read()?->permission_teams);

        config(['permission.teams' => false]);
        $this->artisan('app:install', ['--no-interaction' => true])
            ->expectsOutputToContain('The migrated permission schema does not match permission.teams.')
            ->assertFailed();
        $this->assertSame(true, InstallationState::read()?->permission_teams);
        $this->assertDatabaseCount('users', 1);
    }

    public function test_plain_migration_before_first_install_fixes_the_schema_variant(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->assertSame(0, InstallationState::query()->count());

        config(['permission.teams' => false]);
        $this->artisan('app:install', ['--no-interaction' => true])
            ->expectsOutputToContain('The migrated permission schema does not match permission.teams.')
            ->assertFailed();

        config(['permission.teams' => true]);
        $this->install()->assertSuccessful();
    }

    public function test_a_derived_app_can_override_static_mode_before_first_install(): void
    {
        config(['permission.teams' => false]);
        $this->install()->assertSuccessful();
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame(false, InstallationState::read()?->permission_teams);
    }

    public function test_install_does_not_adopt_an_invalid_installation_state(): void
    {
        $this->install()->assertSuccessful();
        $admin = User::query()->sole()->getAttributes();
        InstallationState::query()->update(['payload' => json_encode(['permission_teams' => null, 'permission_catalog_ready_at' => null], JSON_THROW_ON_ERROR)]);
        $claim = InstallationState::query()->first();
        $this->artisan('app:install', ['--no-interaction' => true])
            ->expectsOutputToContain('Installation state is invalid.')
            ->assertFailed();
        $this->assertEquals($claim, InstallationState::query()->first());
        $this->assertSame($admin, User::query()->sole()->getAttributes());
    }

    public function test_invalid_catalog_is_rejected_before_first_install_writes(): void
    {
        $source = new PermissionCatalogFixture;
        $source->catalog['roles']['unknown'] = ['not.a.declared.permission'];
        $this->app->instance(PermissionCatalog::class, $source);
        $this->artisan('app:install')->expectsOutputToContain('unknown permission')->assertFailed();
        $this->assertFalse(Schema::hasTable('users'));

        $source->catalog['roles']['unknown'] = [];
        $source->catalog['roles']['admin'] = ['portal.access'];
        $this->artisan('app:install')->expectsOutputToContain('complete portal permission catalog')->assertFailed();
        $this->assertFalse(Schema::hasTable('roles'));
    }

    public function test_install_syncs_catalog_defaults_and_reinstall_preserves_operator_choices(): void
    {
        $this->install()->assertSuccessful();
        $this->assertSame(4, DB::table('settings')->where('group', '!=', '_installation')->count());
        InstanceSettings::set('role_definitions', false);
        DB::table('settings')->where('group', 'access')->where('name', 'role_assignments')->delete();

        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame([
            'team_invitations' => true, 'team_direct_add' => false, 'role_definitions' => false, 'role_assignments' => true,
        ], InstanceSettings::values());
        $this->assertSame(4, DB::table('settings')->where('group', '!=', '_installation')->count());
    }

    public function test_reinstall_leaves_new_access_grants_for_explicit_catalog_sync(): void
    {
        $this->install()->assertSuccessful();
        $source = new PermissionCatalogFixture;
        $source->addPermission('reports.read');
        $this->app->instance(PermissionCatalog::class, $source);

        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertDatabaseMissing('permissions', ['name' => 'reports.read']);

        $this->artisan('sync:access')->assertSuccessful();
        $this->assertDatabaseHas('permissions', ['name' => 'reports.read']);
    }

    public function test_install_enforces_email_and_new_password_policy(): void
    {
        $attempt = fn (string $email, string $password): PendingCommand => $this->artisan('app:install')
            ->expectsQuestion('Admin name', 'Fixture Admin')
            ->expectsQuestion('Admin email', $email)
            ->expectsQuestion('Admin username (optional)', '')
            ->expectsQuestion('Admin password (at least 8 characters)', $password)
            ->expectsQuestion('Confirm admin password', $password);

        $attempt('not-a-valid-email', str_repeat('p', 16))->assertFailed();
        $attempt('fixture-admin@example.test', str_repeat('p', 7))->assertFailed();
        $this->assertDatabaseCount('users', 0);

        $attempt('fixture-admin@example.test', str_repeat('p', 16))->assertSuccessful();
        $this->assertDatabaseCount('users', 1);
    }

    public function test_demo_is_opt_in_non_admin_and_repeatable_without_overwriting(): void
    {
        config(['app.url' => 'http://localhost', 'permission.teams' => true, 'auth.access.team_workspace_enabled' => true]);

        $this->install(['--demo' => true])->assertSuccessful();

        $this->assertDatabaseCount('users', 8);
        $this->assertDatabaseHas('teams', ['slug' => 'users-demo-editorial']);
        $this->assertDatabaseHas('audit_log', ['log_name' => 'users_demo_qa']);
        $disabled = User::query()->where('email', 'disabled@users-demo.example.test')->sole();
        $this->assertFalse($disabled->is_admin);
        $this->assertTrue($disabled->is_disabled);
        $enabled = User::query()->where('email', 'nadia@users-demo.example.test')->sole();
        $this->assertFalse($enabled->is_admin);
        $this->assertFalse($enabled->is_disabled);
        $this->assertTrue(Hash::check('password', $enabled->password));
        $enabled->update(['password' => 'edited-local-test-password']);
        $original = $enabled->getAttributes();

        $this->artisan('app:install', ['--demo' => true, '--no-interaction' => true])->assertSuccessful();
        $this->assertSame($original, $enabled->refresh()->getAttributes());
        $this->assertDatabaseCount('users', 8);
    }

    public function test_demo_preflight_rejects_unsupported_app_url_or_teams_before_migrations(): void
    {
        config(['app.url' => 'https://preview.example.test']);
        $this->artisan('app:install', ['--demo' => true])
            ->expectsOutputToContain('loopback APP_URL')->assertFailed();
        $this->assertFalse(Schema::hasTable('migrations'));

        config(['app.url' => 'http://localhost', 'auth.access.team_workspace_enabled' => false]);
        $this->artisan('app:install', ['--demo' => true])
            ->expectsOutputToContain('require Teams')->assertFailed();
        $this->assertFalse(Schema::hasTable('migrations'));
    }

    public function test_demo_failure_leaves_the_admin_claim_available_for_continuation(): void
    {
        config(['app.url' => 'http://localhost', 'permission.teams' => true, 'auth.access.team_workspace_enabled' => true]);

        User::creating(static fn (User $user): bool => $user->is_admin);

        try {
            $this->expectExceptionOnDemoInstall();
        } finally {
            User::flushEventListeners();
        }

        $this->assertDatabaseCount('users', 1);
        $this->assertSame(1, InstallationState::query()->count());
        $this->artisan('app:install', ['--demo' => true, '--no-interaction' => true])->assertSuccessful();
        $this->assertDatabaseCount('users', 8);
    }

    public function test_production_requires_force_and_rejects_demo_before_writes(): void
    {
        $this->app->instance('env', 'production');

        $this->artisan('app:install')->assertFailed();
        $this->assertFalse(Schema::hasTable('migrations'));
        $this->artisan('app:install', ['--force' => true, '--demo' => true])->assertFailed();
        $this->assertFalse(Schema::hasTable('migrations'));

        $this->install(['--force' => true])->assertSuccessful();
        $this->assertDatabaseCount('users', 1);
    }

    public function test_stdin_provisions_with_defaults_once_and_preserves_team_name_on_rerun(): void
    {
        $password = 'Fixture input secret never printed 42!';
        config([
            'installation.admin_name' => '  Initial Owner  ',
            'installation.admin_email' => ' OWNER@EXAMPLE.TEST ',
            'installation.admin_username' => ' Owner.Name ',
            'installation.default_team_name' => 'Operations',
        ]);
        $terminal = $this->mock(InstallerTerminal::class);
        $terminal->shouldReceive('readPasswordFromStdin')->once()->andReturn($password);
        $terminal->shouldNotReceive('generatePassword');
        $options = ['--no-interaction' => true, '--password-stdin' => true];
        $this->artisan('app:install', $options)->doesntExpectOutput($password)->assertSuccessful();
        $account = User::query()->sole();
        $this->assertSame('Initial Owner', $account->name);
        $this->assertSame('owner@example.test', $account->email);
        $this->assertSame('owner.name', $account->username);
        $this->assertTrue(Hash::check($password, $account->password));
        $this->assertDatabaseHas('teams', ['slug' => 'default', 'name' => 'Operations']);

        config(['installation.admin_email' => 'different@example.test', 'installation.default_team_name' => 'Do not rename']);
        $this->artisan('app:install', $options)->assertSuccessful();
        $this->assertSame('owner@example.test', User::query()->sole()->email);
        $this->assertDatabaseHas('teams', ['slug' => 'default', 'name' => 'Operations']);
    }

    public function test_interactive_installer_discloses_generated_password_once_in_a_private_terminal(): void
    {
        $password = 'Fixture generated secret never logged 55!';
        $terminal = $this->mock(InstallerTerminal::class);
        $terminal->shouldReceive('canRevealGeneratedPassword')->once()->andReturn(true);
        $terminal->shouldReceive('generatePassword')->once()->andReturn($password);
        $terminal->shouldNotReceive('readPasswordFromStdin');
        config(['permission.teams' => false, 'installation.default_team_name' => '']);

        $this->artisan('app:install')
            ->expectsQuestion('Admin name', 'Initial Owner')
            ->expectsQuestion('Admin email', 'owner@example.test')
            ->expectsQuestion('Admin username (optional)', '')
            ->expectsConfirmation('Generate a password and show it once on this terminal?', 'yes')
            ->expectsOutput($password)->assertSuccessful();
        $this->assertTrue(Hash::check($password, User::query()->sole()->password));
        $this->assertFalse(Schema::hasTable('teams'));
        $this->artisan('app:install', ['--no-interaction' => true])->doesntExpectOutput($password)->assertSuccessful();
    }

    public function test_invalid_initial_team_name_fails_before_provisioning_or_reading_a_password(): void
    {
        config(['permission.teams' => true, 'installation.default_team_name' => '']);
        $this->mock(InstallerTerminal::class)->shouldNotReceive('readPasswordFromStdin');

        $this->artisan('app:install', ['--no-interaction' => true, '--password-stdin' => true])
            ->expectsOutputToContain('INSTALL_DEFAULT_TEAM_NAME')->assertFailed();
        $this->assertDatabaseEmpty('users');
    }

    private function install(array $options = [], string $username = ''): PendingCommand
    {
        return $this->artisan('app:install', $options)
            ->expectsQuestion('Admin name', 'Test Admin')
            ->expectsQuestion('Admin email', 'admin@example.test')
            ->expectsQuestion('Admin username (optional)', $username)
            ->expectsQuestion('Admin password (at least 8 characters)', 'disposable-test-passphrase')
            ->expectsQuestion('Confirm admin password', 'disposable-test-passphrase');
    }

    private function expectExceptionOnDemoInstall(): void
    {
        try {
            $this->install(['--demo' => true])->run();
            $this->fail('Expected demo seeding to fail.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Users demo account creation was cancelled.', $exception->getMessage());
        }
    }
}
