<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use Tests\TestCase;

final class LifecycleAuditMigrationTest extends TestCase
{
    private const string FILE = '2026_12_16_000046_backfill_lifecycle_audit_log.php';

    protected function setUp(): void
    {
        parent::setUp();

        $paths = array_values(array_filter(
            glob(database_path('legacy-migrations/*.php')) ?: [],
            fn (string $path): bool => basename($path) < self::FILE,
        ));
        $this->artisan('migrate:fresh', ['--realpath' => true, '--path' => $paths])->assertSuccessful();
    }

    public function test_cutover_preserves_history_and_leaves_functional_data_intact(): void
    {
        $member = User::factory()->create();
        $requestedAt = '2026-12-15 06:41:00';
        $resolvedAt = '2026-12-15 06:42:00';
        $requestId = DB::table('portal_access_requests')->insertGetId([
            'user_id' => $member->id, 'reason' => 'Never copy this into audit', 'requested_at' => $requestedAt,
            'resolved_at' => $resolvedAt,
        ]);
        $inviteAudit = DB::table('member_invitation_audits')->insertGetId([
            'user_id' => $member->id, 'actor_id' => 777, 'action' => 'issued', 'channel' => 'link', 'created_at' => $requestedAt,
        ]);
        $requestAudit = DB::table('portal_access_request_audits')->insertGetId([
            'request_id' => $requestId, 'actor_id' => null, 'event' => 'resolved', 'created_at' => $resolvedAt,
        ]);

        $migration = $this->migration();
        $migration->up();
        try {
            $migration->down();
            $this->fail('Consolidated lifecycle history cannot be rolled back silently.');
        } catch (LogicException $error) {
            $this->assertStringContainsString('cannot reconstruct', $error->getMessage());
        }
        $migration->up();

        $this->assertFalse(Schema::hasTable('member_invitation_audits'));
        $this->assertFalse(Schema::hasTable('portal_access_request_audits'));
        $this->assertTrue(Schema::hasTable('member_invitations'));
        $this->assertDatabaseHas('portal_access_requests', ['id' => $requestId, 'reason' => 'Never copy this into audit']);
        $this->assertDatabaseCount('audit_log', 2);
        $this->assertDatabaseHas('audit_log', [
            'legacy_source' => 'member_invitation_audits', 'legacy_id' => $inviteAudit,
            'event' => 'member_invitation.issued', 'subject_id' => $member->id, 'causer_id' => 777,
            'created_at' => $requestedAt, 'updated_at' => $requestedAt, 'properties->channel' => 'link',
        ]);
        $this->assertDatabaseHas('audit_log', [
            'legacy_source' => 'portal_access_request_audits', 'legacy_id' => $requestAudit,
            'event' => 'portal_access_request.resolved', 'subject_id' => $member->id, 'causer_id' => null,
            'created_at' => $resolvedAt, 'updated_at' => $resolvedAt, 'properties->access_request_id' => $requestId,
        ]);
        $properties = DB::table('audit_log')->orderBy('id')->pluck('properties')
            ->map(fn (string $value): array => json_decode($value, true, flags: JSON_THROW_ON_ERROR))->all();
        $this->assertSame([['channel' => 'link'], ['access_request_id' => $requestId]], $properties);
    }

    public function test_invalid_source_is_not_dropped_or_partially_imported(): void
    {
        DB::table('member_invitation_audits')->insert([
            ['user_id' => 25, 'action' => 'accepted', 'created_at' => '2026-12-15 06:40:00'],
            ['user_id' => 26, 'action' => 'bad', 'created_at' => '2026-12-15 06:42:00'],
        ]);

        try {
            $this->migration()->up();
            $this->fail('An invalid event must abort the cutover.');
        } catch (LogicException $exception) {
            $this->assertStringContainsString('Invalid invitation audit event', $exception->getMessage());
        }

        $this->assertDatabaseCount('audit_log', 0);
        $this->assertDatabaseCount('member_invitation_audits', 2);
        $this->assertTrue(Schema::hasTable('portal_access_request_audits'));
    }

    private function migration(): Migration
    {
        return require database_path('legacy-migrations/'.self::FILE);
    }
}
