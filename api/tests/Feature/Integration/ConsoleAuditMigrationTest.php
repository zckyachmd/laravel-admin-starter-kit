<?php

namespace Tests\Feature\Integration;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Support\LegacyAuditSchema;
use Tests\TestCase;

final class ConsoleAuditMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_cli_backfill_preserves_actor_target_and_history_without_duplicates(): void
    {
        LegacyAuditSchema::create('console_user_creation_audits', 'console_user_two_factor_reset_audits', 'user_role_audits');
        $stamp = '2026-12-15 00:01:02';
        DB::table('console_user_creation_audits')->insert(['id' => 7, 'actor_id' => null, 'user_id' => 21, 'first_admin' => true, 'created_at' => $stamp]);
        DB::table('console_user_two_factor_reset_audits')->insert(['id' => 7, 'actor_id' => 21, 'target_id' => 22, 'created_at' => $stamp]);
        DB::table('user_role_audits')->insert(['id' => 7, 'actor_id' => 21, 'target_id' => 23, 'old_is_admin' => false, 'new_is_admin' => true, 'created_at' => $stamp]);
        $migration = require database_path('legacy-migrations/2026_12_16_000044_backfill_console_audits.php');
        $migration->up();
        $migration->up();
        $migration->down();

        $this->assertDatabaseCount('audit_log', 3);
        $this->assertDatabaseHas('audit_log', ['legacy_source' => 'console_user_creation_audits', 'legacy_id' => 7,
            'causer_id' => null, 'causer_type' => null, 'subject_id' => 21, 'properties->first_admin' => true, 'created_at' => $stamp]);
        $this->assertDatabaseHas('audit_log', ['legacy_source' => 'console_user_two_factor_reset_audits', 'legacy_id' => 7,
            'causer_id' => 21, 'subject_id' => 22, 'created_at' => $stamp]);
        $this->assertDatabaseHas('audit_log', ['legacy_source' => 'user_role_audits', 'legacy_id' => 7, 'causer_id' => 21,
            'subject_id' => 23, 'attribute_changes->old->is_admin' => false, 'attribute_changes->attributes->is_admin' => true, 'created_at' => $stamp]);
        $this->assertDatabaseCount('console_user_creation_audits', 1);
        $this->assertDatabaseCount('console_user_two_factor_reset_audits', 1);
        $this->assertDatabaseCount('user_role_audits', 1);
    }
}
