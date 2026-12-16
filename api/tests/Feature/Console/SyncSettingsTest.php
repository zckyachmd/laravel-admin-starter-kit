<?php

namespace Tests\Feature\Console;

use App\Platform\Settings\InstanceSettings;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use Spatie\LaravelSettings\SettingsRepositories\SettingsRepository;
use Tests\TestCase;

final class SyncSettingsTest extends TestCase
{
    public function test_command_requires_schema_then_adds_only_missing_catalog_keys(): void
    {
        $this->artisan('sync:settings')
            ->expectsOutputToContain('Migrate the application database')
            ->assertFailed();

        $this->artisan('migrate')->assertSuccessful();
        $this->assertDatabaseCount('settings', 0);
        $this->assertSame([
            'team_invitations' => true, 'member_invitations' => true, 'team_direct_add' => false, 'role_definitions' => true, 'role_assignments' => true,
        ], InstanceSettings::values());

        InstanceSettings::set('member_invitations', false);
        DB::table('settings')->insert(['group' => 'custom', 'name' => 'other-app-key', 'payload' => 'false']);
        $this->artisan('sync:settings')->expectsOutputToContain('Added 4 missing instance settings')->assertSuccessful();
        $this->artisan('sync:settings')->expectsOutputToContain('Instance settings are up to date. No changes made.')->assertSuccessful();
        $this->assertSame([
            'team_invitations' => true, 'member_invitations' => false, 'team_direct_add' => false, 'role_definitions' => true, 'role_assignments' => true,
        ], InstanceSettings::values());
        $this->assertFalse(app(SettingsRepository::class)->getPropertyPayload('custom', 'other-app-key'));
    }

    public function test_production_requires_force_and_does_not_write_until_approved(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->app->instance('env', 'production');

        $this->artisan('sync:settings')->expectsOutputToContain('production requires --force')->assertFailed();
        $this->assertDatabaseCount('settings', 0);
        $this->artisan('sync:settings', ['--force' => true])
            ->expectsOutputToContain('Added 5 missing instance settings')->assertSuccessful();
        $this->assertDatabaseCount('settings', 5);
    }

    public function test_allowlisted_write_is_atomic_and_joins_outer_transaction(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        InstanceSettings::set('role_assignments', false);

        DB::beginTransaction();
        InstanceSettings::set('role_assignments', true);
        $this->assertTrue(InstanceSettings::values()['role_assignments']);
        DB::rollBack();

        $this->assertFalse(InstanceSettings::values()['role_assignments']);
        $this->assertDatabaseCount('settings', 1);

        try {
            InstanceSettings::set('unregistered', true);
            $this->fail('Only catalog keys are writable.');
        } catch (InvalidArgumentException) {
            $this->assertDatabaseCount('settings', 1);
        }
    }

    public function test_upgrade_preserves_legacy_values_and_custom_rows(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        (require database_path('migrations/2026_12_16_000042_drop_empty_legacy_portal_settings_tables.php'))->down();
        $migration = require database_path('migrations/2026_12_15_000031_copy_legacy_portal_settings.php');
        DB::table('portal_settings')->insert([
            ['key' => 'member_invitations', 'value' => false],
            ['key' => 'role_definitions', 'value' => true],
            ['key' => 'other-app-key', 'value' => false],
        ]);
        InstanceSettings::set('role_definitions', false);

        $migration->up();
        $migration->up();
        $this->assertFalse(InstanceSettings::values()['member_invitations']);
        $this->assertFalse(InstanceSettings::values()['role_definitions']);
        $this->assertFalse(app(SettingsRepository::class)->getPropertyPayload('legacy-portal', 'other-app-key'));
        $this->artisan('sync:settings')->expectsOutputToContain('Added 3 missing instance settings')->assertSuccessful();

        InstanceSettings::set('role_assignments', false);
        $migration->down();
        $this->assertDatabaseHas('portal_settings', ['key' => 'role_definitions', 'value' => false]);
        $this->assertDatabaseHas('portal_settings', ['key' => 'other-app-key', 'value' => false]);

        $schema = require database_path('migrations/2026_12_15_000030_create_spatie_settings_table.php');
        $schema->down();
        $schema->up();
        $migration->up();
        $this->assertFalse(InstanceSettings::values()['role_assignments']);
        $this->assertFalse(app(SettingsRepository::class)->getPropertyPayload('legacy-portal', 'other-app-key'));
    }

    public function test_missing_storage_is_not_interpreted_as_an_absent_key(): void
    {
        $this->assertFalse(Schema::hasTable('settings'));

        $this->expectException(QueryException::class);
        InstanceSettings::values();
    }
}
