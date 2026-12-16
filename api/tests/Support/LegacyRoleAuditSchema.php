<?php

namespace Tests\Support;

use Illuminate\Support\Facades\Schema;

trait LegacyRoleAuditSchema
{
    private function restoreLegacyRoleAuditSchema(): void
    {
        // Recreate the exact pre-cutover schema only in historical migration fixtures.
        foreach ([
            'portal_role_definition_audits' => '2026_12_15_000011_create_portal_role_definition_audits.php',
            'portal_role_assignment_audits' => '2026_12_15_000012_create_portal_role_assignment_audits.php',
        ] as $table => $migration) {
            if (! Schema::hasTable($table)) {
                (require database_path('legacy-migrations/'.$migration))->up();
            }
        }
    }
}
