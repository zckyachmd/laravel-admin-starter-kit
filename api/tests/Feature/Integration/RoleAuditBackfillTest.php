<?php

namespace Tests\Feature\Integration;

use App\Models\AuditLog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Support\LegacyRoleAuditSchema;
use Tests\TestCase;

final class RoleAuditBackfillTest extends TestCase
{
    use LegacyRoleAuditSchema;
    use RefreshDatabase;

    public function test_roles_are_backfilled_idempotently_without_touching_sources(): void
    {
        $this->restoreLegacyRoleAuditSchema();
        $time = '2026-12-15 10:34:59';
        $assignment = DB::table('portal_role_assignment_audits')->insertGetId([
            'actor_id' => 12, 'target_id' => 23, 'role_id' => 34, 'assigned' => false, 'created_at' => $time,
        ]);
        $definition = DB::table('portal_role_definition_audits')->insertGetId([
            'actor_id' => 12, 'role_id' => 34, 'action' => 'created', 'old_permission_count' => null,
            'new_permission_count' => 2, 'name_changed' => false, 'permissions_changed' => true, 'created_at' => $time,
        ]);
        $migration = require database_path('legacy-migrations/2026_12_16_000045_backfill_role_audits.php');
        $migration->up();
        $migration->down();
        $migration->up();

        $this->assertDatabaseCount('audit_log', 2);
        $this->assertDatabaseCount('portal_role_assignment_audits', 1);
        $this->assertDatabaseCount('portal_role_definition_audits', 1);
        $assigned = AuditLog::query()->where('legacy_source', 'portal_role_assignment_audits')->sole();
        $this->assertSame($assignment, $assigned->legacy_id);
        $this->assertSame(12, $assigned->causer_id);
        $this->assertSame(23, $assigned->subject_id);
        $this->assertSame($time, $assigned->getRawOriginal('created_at'));
        $this->assertSame(['role_id' => 34], $assigned->properties->all());
        $this->assertSame(['old' => ['assigned' => true], 'attributes' => ['assigned' => false]], $assigned->attribute_changes->all());
        $created = AuditLog::query()->where('legacy_source', 'portal_role_definition_audits')->sole();
        $this->assertSame($definition, $created->legacy_id);
        $this->assertNull($created->subject_id);
        $this->assertSame('portal_role_definition_created', $created->event);
        $this->assertSame(['role_id' => 34, 'name_changed' => false, 'permissions_changed' => true], $created->properties->all());
        $this->assertSame(['old' => ['permission_count' => null], 'attributes' => ['permission_count' => 2]], $created->attribute_changes->all());
    }
}
