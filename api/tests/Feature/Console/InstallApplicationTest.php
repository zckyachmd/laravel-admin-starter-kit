<?php

namespace Tests\Feature\Console;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Settings\SettingsCatalog;
use Database\Seeders\DemoSeeder;
use Illuminate\Console\CacheCommandMutex;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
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
        $this->assertDatabaseCount('first_admin_claims', 1);
    }

    public function test_fresh_install_continues_after_a_noninteractive_attempt_and_defaults_to_no_demo(): void
    {
        $this->assertFalse(Schema::hasTable('users'));
        $this->assertArrayNotHasKey('identity:provision-first-admin', Artisan::all());

        $this->artisan('app:install', ['--no-interaction' => true, '--demo' => true])->assertFailed();
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('first_admin_claims', 0);

        $this->install()->assertSuccessful();
        $admin = User::query()->sole();
        $this->assertTrue($admin->is_admin);
        $this->assertFalse($admin->is_disabled);

        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame($admin->getAttributes(), User::query()->sole()->getAttributes());
        $this->assertDatabaseCount('first_admin_claims', 1);
    }

    public function test_default_install_persists_teams_mode_and_refuses_a_different_reinstall(): void
    {
        $this->assertTrue(config('permission.teams'));
        $this->install()->assertSuccessful();
        $this->assertDatabaseHas('first_admin_claims', ['id' => 1, 'permission_teams' => true]);

        config(['permission.teams' => false]);
        $this->artisan('app:install', ['--no-interaction' => true])
            ->expectsOutputToContain('The migrated permission schema does not match permission.teams.')
            ->assertFailed();
        $this->assertDatabaseHas('first_admin_claims', ['id' => 1, 'permission_teams' => true]);
        $this->assertDatabaseCount('users', 1);
    }

    public function test_plain_migration_before_first_install_fixes_the_schema_variant(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->assertDatabaseCount('first_admin_claims', 0);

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
        $this->assertDatabaseHas('first_admin_claims', ['id' => 1, 'permission_teams' => false]);
    }

    public function test_existing_install_records_its_config_without_changing_the_first_admin(): void
    {
        $this->install()->assertSuccessful();
        $admin = User::query()->sole()->getAttributes();
        DB::table('first_admin_claims')->where('id', 1)->update(['permission_teams' => null]);
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertDatabaseHas('first_admin_claims', ['id' => 1, 'permission_teams' => true]);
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
        $this->assertDatabaseCount('portal_settings', 3);
        SettingsCatalog::set('role_definitions', false);
        DB::table('portal_settings')->where('key', 'role_assignments')->delete();

        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame([
            'member_invitations' => true, 'role_definitions' => false, 'role_assignments' => true,
        ], SettingsCatalog::values());
        $this->assertDatabaseCount('portal_settings', 3);
    }

    public function test_install_uses_the_configured_password_and_email_policy(): void
    {
        config(['auth.account.password_min_length' => 24]);

        $attempt = function (): PendingCommand {
            return $this->artisan('app:install')
                ->expectsQuestion('Admin name', 'Fixture Admin')
                ->expectsQuestion('Admin email', 'fixture-admin@example.test')
                ->expectsQuestion('Admin password (at least 24 characters)', str_repeat('r', 24))
                ->expectsQuestion('Confirm admin password', str_repeat('r', 24));
        };

        config(['auth.account.email_rules' => ['required', 'string', 'email:rfc', 'max:20']]);
        $attempt()->assertFailed();
        $this->assertDatabaseCount('users', 0);

        config(['auth.account.email_rules' => ['required', 'string', 'email:rfc', 'max:254']]);
        $attempt()->assertSuccessful();
        $this->assertDatabaseCount('users', 1);
    }

    public function test_demo_is_disabled_non_admin_and_repeatable_without_overwriting(): void
    {
        $this->install(['--demo' => true])->assertSuccessful();

        $demo = User::query()->where('email', 'sample@example.test')->sole();
        $this->assertFalse($demo->is_admin);
        $this->assertTrue($demo->is_disabled);
        $this->assertSame('bcrypt', password_get_info($demo->password)['algoName']);
        $demo->update(['name' => 'Edited sample']);
        $original = $demo->getAttributes();

        $this->artisan('app:install', ['--demo' => true, '--no-interaction' => true])->assertSuccessful();
        $this->assertSame($original, $demo->refresh()->getAttributes());
        $this->assertDatabaseCount('users', 2);
    }

    public function test_demo_failure_leaves_the_admin_claim_available_for_continuation(): void
    {
        User::creating(static fn (User $user): bool => $user->is_admin);

        try {
            $this->expectExceptionOnDemoInstall();
        } finally {
            User::flushEventListeners();
        }

        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('first_admin_claims', 1);
        $this->artisan('app:install', ['--demo' => true, '--no-interaction' => true])->assertSuccessful();
        $this->assertDatabaseCount('users', 2);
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

    public function test_direct_demo_seed_rejects_nonlocal_environments(): void
    {
        $this->app->instance('env', 'staging');

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Demo data is only available in local and testing environments.');
        $this->seed(DemoSeeder::class);
    }

    public function test_direct_demo_seed_preserves_pending_first_admin_setup(): void
    {
        $this->artisan('migrate')->assertSuccessful();

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Provision the first admin before seeding demo data.');
        $this->seed(DemoSeeder::class);
    }

    private function install(array $options = []): PendingCommand
    {
        return $this->artisan('app:install', $options)
            ->expectsQuestion('Admin name', 'Test Admin')
            ->expectsQuestion('Admin email', 'admin@example.test')
            ->expectsQuestion('Admin password (at least 16 characters)', 'disposable-test-passphrase')
            ->expectsQuestion('Confirm admin password', 'disposable-test-passphrase');
    }

    private function expectExceptionOnDemoInstall(): void
    {
        try {
            $this->install(['--demo' => true])->run();
            $this->fail('Expected demo seeding to fail.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Demo account creation was cancelled.', $exception->getMessage());
        }
    }
}
