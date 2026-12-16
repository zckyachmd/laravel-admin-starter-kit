<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = ['portal_settings', 'portal_settings_audits'];

    public function up(): void
    {
        if (! Schema::hasTable('settings') || ! Schema::hasTable('audit_log')) {
            throw new LogicException('Settings and audit_log must exist before legacy cleanup.');
        }

        // Preflight both tables before any DDL; MySQL may commit it implicitly.
        foreach (self::TABLES as $table) {
            if (Schema::hasTable($table) && DB::table($table)->exists()) {
                throw new LogicException("Legacy table {$table} is not empty. Verify and archive its data before cleanup.");
            }
        }

        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
    }

    public function down(): void
    {
        // The migration only drops empty tables. Restore their original schemas.
        if (! Schema::hasTable('portal_settings')) {
            (require __DIR__.'/2026_12_15_000014_create_portal_settings_table.php')->up();
        }

        if (! Schema::hasTable('portal_settings_audits')) {
            (require __DIR__.'/2026_12_15_000015_create_portal_settings_audits_table.php')->up();
        }
    }
};
