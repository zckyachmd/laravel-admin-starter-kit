<?php

namespace Tests\Feature\Api\V1\Audit;

use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use LogicException;
use Spatie\Activitylog\Actions\LogActivityAction;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\RequestsDirectoryExports;
use Tests\TestCase;

final class AuditTrailTest extends TestCase
{
    use RefreshDatabase;
    use RequestsDirectoryExports;

    public function test_export_and_changed_preferences_are_separate_and_redacted(): void
    {
        $admin = $this->createPortalAdmin();
        $this->travelTo(now('UTC')->setDate(2026, 12, 16)->setTime(0, 0));

        User::factory()->create(['name' => 'Synthetic-secret']);
        $exportResponse = $this->requestDirectoryExport($admin, ['q' => 'synthetic-secret'], [
            'X-Request-ID' => 'synthetic-untrusted-id',
        ])->assertAccepted();
        $this->runDirectoryExport($exportResponse->json('data.id'));
        $this->putJson('/api/v1/account/preferences', ['web_push_enabled' => true, 'locale' => 'en', 'theme' => 'system'], ['X-Expected-Account' => $admin->public_id])->assertOk();
        $this->assertDatabaseCount('activity_log', 1);

        $preferences = ['web_push_enabled' => false, 'locale' => 'id', 'theme' => 'dark'];
        $auditResponse = $this->putJson('/api/v1/account/preferences', $preferences, ['X-Expected-Account' => $admin->public_id])->assertOk();
        $this->putJson('/api/v1/account/preferences', $preferences, ['X-Expected-Account' => $admin->public_id])->assertOk();
        $this->assertDatabaseCount('activity_log', 1);
        $this->assertDatabaseCount('audit_log', 1);
        $export = Activity::query()->where('log_name', ActivityRecorder::ACTIVITY)->sole();
        $this->assertSame(['request_id' => $exportResponse->headers->get('X-Request-ID')], $export->properties?->all());
        $this->assertNotSame('synthetic-untrusted-id', $export->getProperty('request_id'));
        $this->assertEmpty($export->attribute_changes);
        $audit = AuditLog::query()->where('log_name', AuditLogWriter::LOG_NAME)->sole();
        $this->assertSame(['request_id' => $auditResponse->headers->get('X-Request-ID')], $audit->properties?->all());
        $this->assertSame(['old' => ['web_push_enabled' => true], 'attributes' => ['web_push_enabled' => false]], $audit->attribute_changes?->all());

        // A future record with additional stored attributes must not widen the wire DTO.
        $audit->update(['properties' => ['secret' => 'synthetic-secret']]);

        $this->getJson('/api/v1/activity')->assertExactJson([
            'data' => [['actor_id' => $admin->public_id, 'actor_name' => $admin->name, 'event' => 'user_directory_exported', 'occurred_at' => '2026-12-16T00:00:00Z']],
            'has_more' => false,
        ]);
        $this->getJson('/api/v1/audit-trail')->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson([
            'data' => [[
                'actor_id' => $admin->public_id, 'subject_user_id' => $admin->public_id,
                'event' => 'web_push_preference_changed', 'field' => 'web_push_enabled',
                'before' => true, 'after' => false, 'occurred_at' => '2026-12-16T00:00:00Z',
            ]],
            'has_more' => false,
        ]);
    }

    public function test_audit_trail_permission_is_separate_from_activity(): void
    {
        $this->getJson('/api/v1/audit-trail')->assertUnauthorized();
        $admin = $this->createPortalAdmin();
        $permission = DB::table('permissions')->where('name', PermissionCatalog::READ_AUDIT_TRAIL)->value('id');
        DB::table('role_has_permissions')->where('permission_id', $permission)->delete();

        $this->actingAs($admin)->getJson('/api/v1/activity')->assertOk();
        $this->getJson('/api/v1/audit-trail')->assertForbidden();
    }

    public function test_preference_mutation_rolls_back_if_package_does_not_persist_the_audit(): void
    {
        $admin = $this->createPortalAdmin();
        $this->mock(LogActivityAction::class)
            ->shouldReceive('execute')
            ->andReturn(new Activity);

        $this->withoutExceptionHandling();
        try {
            $this->actingAs($admin)->putJson('/api/v1/account/preferences', [
                'web_push_enabled' => false, 'locale' => 'id', 'theme' => 'dark',
            ], ['X-Expected-Account' => $admin->public_id]);
            $this->fail('The change should not succeed without its audit record.');
        } catch (LogicException $exception) {
            $this->assertSame('Web push preference changed audit record was not written.', $exception->getMessage());
        }

        $this->assertDatabaseMissing('user_preferences', ['user_id' => $admin->id, 'web_push_enabled' => false]);
        $this->assertDatabaseCount('activity_log', 0);
        $this->assertDatabaseCount('audit_log', 0);
    }
}
