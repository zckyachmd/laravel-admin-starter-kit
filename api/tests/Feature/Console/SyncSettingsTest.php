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
            'team_invitations' => true, 'team_direct_add' => false, 'role_definitions' => true, 'role_assignments' => true,
        ], InstanceSettings::values());

        InstanceSettings::set('team_invitations', false);
        DB::table('settings')->insert(['group' => 'custom', 'name' => 'other-app-key', 'payload' => 'false']);
        $this->artisan('sync:settings')->expectsOutputToContain('Added 3 missing instance settings')->assertSuccessful();
        $this->artisan('sync:settings')->expectsOutputToContain('Instance settings are up to date. No changes made.')->assertSuccessful();
        $this->assertSame([
            'team_invitations' => false, 'team_direct_add' => false, 'role_definitions' => true, 'role_assignments' => true,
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
            ->expectsOutputToContain('Added 4 missing instance settings')->assertSuccessful();
        $this->assertDatabaseCount('settings', 4);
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

    public function test_missing_storage_is_not_interpreted_as_an_absent_key(): void
    {
        $this->assertFalse(Schema::hasTable('settings'));

        $this->expectException(QueryException::class);
        InstanceSettings::values();
    }
}
