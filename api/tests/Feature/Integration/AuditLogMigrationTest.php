<?php

namespace Tests\Feature\Integration;

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use Tests\TestCase;

final class AuditLogMigrationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('migrate:fresh')->assertSuccessful();
        $this->cleanup()->down();
    }

    protected function tearDown(): void
    {
        $this->artisan('migrate:fresh')->assertSuccessful();
        parent::tearDown();
    }

    public function test_cleanup_recreates_empty_legacy_schemas_on_rollback_without_touching_targets(): void
    {
        $this->assertTrue(Schema::hasTable('portal_settings'));
        $this->assertTrue(Schema::hasTable('portal_settings_audits'));
        $this->push();
        $this->backfill()->up();

        $this->cleanup()->up();
        $this->cleanup()->up();
        $this->assertFalse(Schema::hasTable('portal_settings'));
        $this->assertFalse(Schema::hasTable('portal_settings_audits'));
        $this->assertTrue(Schema::hasTable('settings'));
        $this->assertDatabaseCount('audit_log', 1);

        $this->cleanup()->down();
        $this->assertDatabaseCount('portal_settings', 0);
        $this->assertDatabaseCount('portal_settings_audits', 0);
        $this->assertDatabaseCount('audit_log', 1);
    }

    public function test_cleanup_refuses_nonempty_sources_before_dropping_either_table(): void
    {
        $id = $this->setting('role_definitions');
        $this->backfill()->up();

        try {
            $this->cleanup()->up();
            $this->fail('Cleanup must not drop a populated legacy table.');
        } catch (LogicException $error) {
            $this->assertStringContainsString('portal_settings_audits is not empty', $error->getMessage());
        }

        $this->assertTrue(Schema::hasTable('portal_settings'));
        $this->assertDatabaseHas('portal_settings_audits', ['id' => $id]);
        $this->assertDatabaseCount('audit_log', 1);
        DB::table('portal_settings_audits')->delete();
        DB::table('portal_settings')->insert(['key' => 'other-app-key', 'value' => false]);

        $this->expectExceptionMessage('portal_settings is not empty');
        $this->cleanup()->up();
    }

    private function cleanup(): Migration
    {
        return require database_path('legacy-migrations/2026_12_16_000042_drop_empty_legacy_portal_settings_tables.php');
    }

    public function test_backfill_preserves_both_sources_and_can_safely_rerun(): void
    {
        $pushId = $this->push();
        $settingsId = $this->setting('role_definitions');
        DB::table('activity_log')->insert(['log_name' => 'portal_activity', 'event' => 'module_visited', 'description' => 'Portal module visited']);

        $migration = $this->backfill();
        $migration->up();
        $migration->down();
        $migration->up();

        $this->assertDatabaseCount('audit_log', 2);
        $this->assertDatabaseCount('activity_log', 2);
        $this->assertDatabaseHas('portal_settings_audits', ['id' => $settingsId, 'setting' => 'role_definitions']);

        $push = DB::table('audit_log')->where('legacy_source', 'activity_log')->where('legacy_id', $pushId)->sole();
        $this->assertSame('web_push_preference_changed', $push->event);
        $this->assertSame('App\\Models\\User', $push->subject_type);
        $this->assertSame(77, (int) $push->subject_id);
        $this->assertSame(77, (int) $push->causer_id);
        $this->assertSame('2026-12-16 01:02:03', $push->created_at);
        $this->assertSame('2026-12-16 01:02:04', $push->updated_at);
        $changes = json_decode($push->attribute_changes, true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame(['web_push_enabled' => true], $changes['old']);
        $this->assertSame(['web_push_enabled' => false], $changes['attributes']);
        $this->assertSame(['request_id' => str_repeat('a', 32)], json_decode($push->properties, true, flags: JSON_THROW_ON_ERROR));

        $settings = DB::table('audit_log')->where('legacy_source', 'portal_settings_audits')->where('legacy_id', $settingsId)->sole();
        $this->assertSame('portal_setting_changed', $settings->event);
        $this->assertSame(42, (int) $settings->causer_id);
        $this->assertNull($settings->subject_id);
        $this->assertNull($settings->properties);
        $this->assertSame('2026-12-16 01:00:02', $settings->created_at);
        $changes = json_decode($settings->attribute_changes, true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame(['role_definitions' => false], $changes['old']);
        $this->assertSame(['role_definitions' => true], $changes['attributes']);
    }

    public function test_invalid_source_row_rolls_back_the_whole_transfer_and_leaves_source_untouched(): void
    {
        $this->push();
        $id = $this->setting('unexpected-setting');

        try {
            $this->backfill()->up();
            $this->fail('An invalid historical audit row must abort the backfill.');
        } catch (LogicException $exception) {
            $this->assertSame("Invalid portal_settings_audits row {$id}.", $exception->getMessage());
        }

        $this->assertDatabaseCount('audit_log', 0);
        $this->assertDatabaseCount('activity_log', 1);
        $this->assertDatabaseHas('portal_settings_audits', ['id' => $id, 'setting' => 'unexpected-setting']);
    }

    public function test_rollback_cannot_drop_audit_history_written_after_cutover(): void
    {
        DB::table('audit_log')->insert([
            'log_name' => 'portal_audit', 'event' => 'web_push_preference_changed', 'description' => 'Live audit',
        ]);

        $this->backfill()->down();
        $this->assertDatabaseCount('audit_log', 1);

        /** @var Migration $schema */
        $schema = require database_path('legacy-migrations/2026_12_16_000040_create_audit_log_table.php');
        $this->expectExceptionMessage('Cannot drop audit_log while it contains audit history.');
        $schema->down();
    }

    private function backfill(): Migration
    {
        return require database_path('legacy-migrations/2026_12_16_000041_backfill_audit_log.php');
    }

    private function push(): int
    {
        return (int) DB::table('activity_log')->insertGetId([
            'log_name' => 'portal_audit',
            'event' => 'web_push_preference_changed',
            'description' => 'Historical push',
            'subject_type' => 'App\\Models\\User',
            'subject_id' => 77,
            'causer_type' => 'App\\Models\\User',
            'causer_id' => 77,
            'attribute_changes' => json_encode([
                'old' => ['web_push_enabled' => true, 'secret' => 'dummy'],
                'attributes' => ['web_push_enabled' => false, 'secret' => 'dummy'],
            ], JSON_THROW_ON_ERROR),
            'properties' => json_encode(['request_id' => str_repeat('a', 32), 'secret' => 'dummy'], JSON_THROW_ON_ERROR),
            'created_at' => '2026-12-16 01:02:03',
            'updated_at' => '2026-12-16 01:02:04',
        ]);
    }

    private function setting(string $setting): int
    {
        return (int) DB::table('portal_settings_audits')->insertGetId([
            'actor_id' => 42,
            'setting' => $setting,
            'previous' => false,
            'current' => true,
            'created_at' => '2026-12-16 01:00:02',
        ]);
    }
}
