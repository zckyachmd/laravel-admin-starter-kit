<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class StatusAndImportLegacyMigrationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('migrate:fresh')->assertSuccessful();
    }

    protected function tearDown(): void
    {
        $this->artisan('migrate:fresh')->assertSuccessful();
        parent::tearDown();
    }

    public function test_status_backfill_keeps_audit_identity_and_can_be_repeated(): void
    {
        if (! Schema::hasTable('user_status_audits')) {
            (require database_path('legacy-migrations/2026_12_14_000001_create_user_status_audits_table.php'))->up();
        }
        $stamp = '2026-12-16 00:00:00';
        DB::table('user_status_audits')->insert([
            'id' => 17, 'actor_id' => 9, 'target_id' => 11,
            'old_is_disabled' => false, 'new_is_disabled' => true, 'created_at' => $stamp,
        ]);
        $migration = require database_path('legacy-migrations/2026_12_16_000047_backfill_user_status_audit_log.php');
        $migration->up();
        $migration->up();

        $event = DB::table('audit_log')->where('legacy_source', 'user_status_audits')->where('legacy_id', 17)->sole();
        $this->assertSame('user_status_changed', $event->event);
        $this->assertSame([9, 11], [(int) $event->causer_id, (int) $event->subject_id]);
        $this->assertSame($stamp, $event->created_at);
        $this->assertSame(['old' => ['is_disabled' => false], 'attributes' => ['is_disabled' => true]],
            json_decode($event->attribute_changes, true, flags: JSON_THROW_ON_ERROR));
        $this->assertDatabaseCount('activity_log', 0);
    }

    public function test_retirement_removes_import_rows_without_touching_accounts_or_audit_records(): void
    {
        $this->assertFalse(Schema::hasTable('user_import_runs'));
        $this->assertFalse(Schema::hasTable('user_import_audits'));

        // Recreate the last installed predecessor schema to exercise a populated upgrade.
        (require database_path('legacy-migrations/2026_12_15_000001_create_user_import_audits_table.php'))->up();
        (require database_path('legacy-migrations/2026_12_16_000048_rename_user_import_runs.php'))->up();
        $user = User::factory()->create();
        DB::table('user_import_runs')->insert([
            'id' => 12, 'actor_id' => $user->id, 'created' => 2, 'skipped' => 3, 'rejected' => 1,
            'created_at' => '2026-12-16 00:00:00',
        ]);
        $audit = DB::table('audit_log')->insertGetId([
            'log_name' => 'audit', 'description' => 'Historical audit event', 'event' => 'historical_import',
        ]);

        $migration = require database_path('legacy-migrations/2026_12_16_000063_drop_retired_user_import_runs.php');
        $migration->up();
        $migration->up();

        $this->assertFalse(Schema::hasTable('user_import_runs'));
        $this->assertFalse(Schema::hasTable('user_import_audits'));
        $this->assertDatabaseHas('users', ['id' => $user->id]);
        $this->assertDatabaseHas('audit_log', ['id' => $audit, 'event' => 'historical_import']);
        $this->assertFalse(Schema::hasTable('member_invitations'));
    }
}
