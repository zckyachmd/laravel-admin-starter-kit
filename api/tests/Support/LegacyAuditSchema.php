<?php

namespace Tests\Support;

use Illuminate\Support\Facades\Schema;

final class LegacyAuditSchema
{
    public static function create(string ...$tables): void
    {
        $migrations = [
            'console_user_creation_audits' => '2026_12_15_000016_create_console_user_creation_audits.php',
            'console_user_two_factor_reset_audits' => '2026_12_15_000017_create_console_user_two_factor_reset_audits.php',
            'user_role_audits' => '2026_12_15_000005_create_user_role_audits_table.php',
            'portal_role_definition_audits' => '2026_12_15_000011_create_portal_role_definition_audits.php',
            'portal_role_assignment_audits' => '2026_12_15_000012_create_portal_role_assignment_audits.php',
            'user_status_audits' => '2026_12_14_000001_create_user_status_audits_table.php',
        ];
        foreach ($tables as $table) {
            if (! Schema::hasTable($table)) {
                $migration = require database_path('legacy-migrations/'.$migrations[$table]);
                $migration->up();
            }
        }
    }
}
