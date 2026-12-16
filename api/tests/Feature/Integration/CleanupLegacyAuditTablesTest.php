<?php

namespace Tests\Feature\Integration;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use Tests\Support\LegacyAuditSchema;
use Tests\TestCase;

final class CleanupLegacyAuditTablesTest extends TestCase
{
    use RefreshDatabase;

    public function test_verified_creation_and_empty_sources_are_removed_but_populated_unverified_sources_remain(): void
    {
        $this->prepareSource();
        DB::table('user_role_audits')->insert(['actor_id' => 42, 'target_id' => 77, 'old_is_admin' => false, 'new_is_admin' => true, 'created_at' => '2026-12-16 00:01:02']);
        $migration = require database_path('legacy-migrations/2026_12_16_000049_drop_verified_legacy_audit_tables.php');
        $migration->up();
        $migration->up();

        $this->assertFalse(Schema::hasTable('console_user_creation_audits'));
        $this->assertFalse(Schema::hasTable('console_user_two_factor_reset_audits'));
        $this->assertDatabaseCount('user_role_audits', 1);
        $this->assertDatabaseCount('audit_log', 1);
        $this->expectExceptionMessage('Legacy audit cleanup is irreversible.');
        $migration->down();
    }

    public function test_same_provenance_with_mismatched_metadata_stops_before_any_drop(): void
    {
        $this->prepareSource();
        DB::table('audit_log')->where('legacy_source', 'console_user_creation_audits')
            ->update(['properties' => '{"first_admin":true,"unexpected":"value"}']);

        $migration = require database_path('legacy-migrations/2026_12_16_000049_drop_verified_legacy_audit_tables.php');
        try {
            $migration->up();
            $this->fail('Expected provenance mismatch to stop cleanup.');
        } catch (LogicException $exception) {
            $this->assertStringContainsString('does not match its canonical copy', $exception->getMessage());
        }
        $this->assertTrue(Schema::hasTable('console_user_two_factor_reset_audits'));
        $this->assertDatabaseCount('console_user_creation_audits', 1);
    }

    private function prepareSource(): void
    {
        LegacyAuditSchema::create('console_user_creation_audits', 'console_user_two_factor_reset_audits', 'user_role_audits');
        DB::table('console_user_creation_audits')->insert(['actor_id' => null, 'user_id' => 42, 'first_admin' => true, 'created_at' => '2026-12-16 00:01:02']);
        $backfill = require database_path('legacy-migrations/2026_12_16_000044_backfill_console_audits.php');
        $backfill->up();
    }
}
