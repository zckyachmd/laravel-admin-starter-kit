<?php

namespace Tests\Feature\Console;

use App\Platform\Settings\SettingsCatalog;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use Tests\TestCase;

final class SyncSettingsTest extends TestCase
{
    public function test_command_requires_schema_then_adds_only_missing_catalog_keys(): void
    {
        $this->artisan('sync:settings')
            ->expectsOutputToContain('Migrate the application database')
            ->assertFailed();

        $this->artisan('migrate')->assertSuccessful();
        $this->assertDatabaseCount('portal_settings', 0);
        $this->assertSame([
            'member_invitations' => true, 'role_definitions' => true, 'role_assignments' => true,
        ], SettingsCatalog::values());

        SettingsCatalog::set('member_invitations', false);
        DB::table('portal_settings')->insert(['key' => 'other-app-key', 'value' => false]);
        $this->artisan('sync:settings')->expectsOutputToContain('Added 2 missing portal setting(s)')->assertSuccessful();
        $this->artisan('sync:settings')->expectsOutputToContain('Added 0 missing portal setting(s)')->assertSuccessful();
        $this->assertSame([
            'member_invitations' => false, 'role_definitions' => true, 'role_assignments' => true,
        ], SettingsCatalog::values());
        $this->assertDatabaseHas('portal_settings', ['key' => 'other-app-key', 'value' => false]);
    }

    public function test_production_requires_force_and_does_not_write_until_approved(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        $this->app->instance('env', 'production');

        $this->artisan('sync:settings')->expectsOutputToContain('production requires --force')->assertFailed();
        $this->assertDatabaseCount('portal_settings', 0);
        $this->artisan('sync:settings', ['--force' => true])
            ->expectsOutputToContain('Added 3 missing portal setting(s)')->assertSuccessful();
        $this->assertDatabaseCount('portal_settings', 3);
    }

    public function test_allowlisted_write_is_atomic_and_joins_outer_transaction(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        SettingsCatalog::set('role_assignments', false);

        DB::beginTransaction();
        SettingsCatalog::set('role_assignments', true);
        $this->assertTrue(SettingsCatalog::values()['role_assignments']);
        DB::rollBack();

        $this->assertFalse(SettingsCatalog::values()['role_assignments']);
        $this->assertDatabaseCount('portal_settings', 1);

        try {
            SettingsCatalog::set('unregistered', true);
            $this->fail('Only catalog keys are writable.');
        } catch (InvalidArgumentException) {
            $this->assertDatabaseCount('portal_settings', 1);
        }
    }

    public function test_missing_storage_is_not_interpreted_as_an_absent_key(): void
    {
        $this->assertFalse(Schema::hasTable('portal_settings'));

        $this->expectException(QueryException::class);
        SettingsCatalog::values();
    }
}
