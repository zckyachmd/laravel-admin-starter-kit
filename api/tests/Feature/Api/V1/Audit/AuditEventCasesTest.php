<?php

namespace Tests\Feature\Api\V1\Audit;

use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

final class AuditEventCasesTest extends TestCase
{
    use RefreshDatabase;

    public function test_audit_projects_only_allowlisted_shapes_with_historical_identifiers(): void
    {
        $admin = $this->createPortalAdmin();
        $this->travelTo(now('UTC')->setDate(2026, 12, 17)->setTime(9, 12, 0));

        // Existing users are linkable by UUID without expanding audit metadata.
        $actorAccount = User::factory()->create();
        $subjectAccount = User::factory()->create();
        $actor = $actorAccount->id;
        $subject = $subjectAccount->id;
        $actedOnUser = ['actor_id' => $actorAccount->id, 'subject_user_id' => $subjectAccount->id];
        $actorOnly = ['actor_id' => $actorAccount->id];
        $noActor = ['actor_id' => null, 'subject_user_id' => $subjectAccount->id];
        $examples = [
            [
                'console_user_created', $actor, $subject, ['first_admin' => false], [],
                $actedOnUser + ['first_admin' => false],
            ],
            [
                'console_user_created', null, $subject, ['first_admin' => true], [],
                $noActor + ['first_admin' => true],
            ],
            ['console_user_two_factor_reset', $actor, $subject, [], [], $actedOnUser],
            [
                'admin_role_granted', $actor, $subject, [], $this->difference('is_admin', false, true),
                $actedOnUser + ['field' => 'is_admin', 'before' => false, 'after' => true],
            ],
            [
                'portal_role_assignment_changed', $actor, $subject, ['role_id' => 41], $this->difference('assigned', true, false),
                $actedOnUser + ['role_id' => 41, 'assigned' => false],
            ],
            [
                'portal_role_definition_created', $actor, null,
                ['role_id' => 41, 'name_changed' => true, 'permissions_changed' => true],
                $this->difference('permission_count', null, 2),
                $actorOnly + ['role_id' => 41, 'name_changed' => true, 'permissions_changed' => true, 'field' => 'permission_count', 'before' => null, 'after' => 2],
            ],
            [
                'portal_role_definition_updated', $actor, null,
                ['role_id' => 41, 'name_changed' => false, 'permissions_changed' => true],
                $this->difference('permission_count', 2, 2),
                $actorOnly + ['role_id' => 41, 'name_changed' => false, 'permissions_changed' => true, 'field' => 'permission_count', 'before' => 2, 'after' => 2],
            ],
            [
                'user_status_changed', $actor, $subject, [], $this->difference('is_disabled', true, false),
                $actedOnUser + ['field' => 'is_disabled', 'before' => true, 'after' => false],
            ],
            [
                'member_invitation.issued', $actor, $subject, ['channel' => 'email'], [],
                $actedOnUser + ['channel' => 'email'],
            ],
            [
                'member_invitation.failed', null, $subject, ['channel' => 'link'], [],
                $noActor + ['channel' => 'link'],
            ],
            ['member_invitation.accepted', null, $subject, [], [], $noActor],
            [
                'portal_access_request.submitted', $subject, $subject, ['access_request_id' => 77], [],
                ['actor_id' => $subjectAccount->id, 'subject_user_id' => $subjectAccount->id, 'access_request_id' => 77],
            ],
            [
                'portal_access_request.resolved', null, $subject, ['access_request_id' => 77], [],
                $noActor + ['access_request_id' => 77],
            ],
            [
                'portal_setting_changed', $actor, null, [], $this->difference('member_invitations', true, false),
                $actorOnly + ['subject_user_id' => null, 'field' => 'member_invitations', 'before' => true, 'after' => false],
            ],
            [
                'web_push_preference_changed', $subject, $subject, [], $this->difference('web_push_enabled', true, false),
                ['actor_id' => $subjectAccount->id, 'subject_user_id' => $subjectAccount->id, 'field' => 'web_push_enabled', 'before' => true, 'after' => false],
            ],
        ];

        $expected = [];
        foreach ($examples as [$event, $actorId, $subjectId, $props, $changes, $public]) {
            $this->auditCase($event, $actorId, $subjectId, $props, $changes);
            $expected[] = $public + ['event' => $event, 'occurred_at' => '2026-12-17T09:12:00Z'];
        }

        $this->actingAs($admin)->getJson('/api/v1/audit-trail')->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => array_reverse($expected), 'has_more' => false]);
    }

    public function test_only_authorized_application_auditors_see_valid_status_reasons(): void
    {
        $admin = $this->createPortalAdmin();
        $target = User::factory()->create();
        $diff = $this->difference('is_disabled', false, true);
        $detail = str_repeat('é', 500);
        $this->auditCase('user_status_changed', $admin->id, $target->id, [
            'reason' => 'security', 'reason_detail' => $detail, 'request_id' => 'synthetic-private-marker',
        ], $diff);
        $this->auditCase('user_status_changed', $admin->id, $target->id, ['reason' => 'unrecognized', 'reason_detail' => 'redacted category'], $diff);
        $this->auditCase('user_status_changed', $admin->id, $target->id, ['reason' => 'other', 'reason_detail' => str_repeat('x', 501)], $diff);
        $this->auditCase('user_status_changed', $admin->id, $target->id, ['reason' => 'other', 'reason_detail' => "invalid\0text"], $diff);
        $this->auditCase('admin_role_granted', $admin->id, $target->id, ['reason' => 'other', 'reason_detail' => 'different event'], $this->difference('is_admin', false, true));

        $this->actingAs($admin)->getJson('/api/v1/audit-trail')->assertOk()
            ->assertJsonPath('data.4.reason', 'security')->assertJsonPath('data.4.reason_detail', $detail)
            ->assertJsonMissingPath('data.0.reason')->assertJsonMissingPath('data.1.reason')
            ->assertJsonMissingPath('data.2.reason')->assertJsonMissingPath('data.3.reason')
            ->assertJsonMissingPath('data.4.request_id');
        $this->getJson('/api/v1/users/status-history?user_id='.$target->id)->assertOk()
            ->assertJsonPath('data.3.reason_detail', $detail)
            ->assertJsonPath('data.0.reason_detail', null)->assertJsonPath('data.1.reason_detail', null)
            ->assertJsonPath('data.2.reason_detail', null);
        $this->getJson('/api/v1/activity')->assertOk()->assertDontSee('reason_detail')->assertDontSee($detail);

        $permission = DB::table('permissions')->where('name', PermissionCatalog::CHANGE_MEMBER_STATUS)->value('id');
        DB::table('role_has_permissions')->where('permission_id', $permission)->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        $this->actingAs($admin->fresh())->getJson('/api/v1/audit-trail')->assertOk()->assertJsonCount(5, 'data')
            ->assertJsonPath('data.4.before', false)->assertJsonMissingPath('data.4.reason')
            ->assertJsonMissingPath('data.4.reason_detail');
        $this->getJson('/api/v1/users/status-history?user_id='.$target->id)->assertOk()
            ->assertJsonMissingPath('data.3.reason')->assertJsonMissingPath('data.3.reason_detail');
    }

    public function test_a_team_scoped_projection_never_returns_account_reason_text(): void
    {
        $entry = $this->auditCase('user_status_changed', (string) Str::uuid7(), (string) Str::uuid7(), [
            'reason' => 'other', 'reason_detail' => 'application only',
        ], $this->difference('is_disabled', true, false));
        $entry->setAttribute('team_id', (string) Str::uuid7());
        $projected = app(AuditTrailEntry::class)->project($entry, (new User)->getMorphClass(), true);

        $this->assertIsArray($projected);
        $this->assertArrayNotHasKey('reason', $projected);
        $this->assertArrayNotHasKey('reason_detail', $projected);
    }

    public function test_invalid_rows_do_not_leak_or_consume_the_fifty_visible_slots(): void
    {
        $admin = $this->createPortalAdmin();
        $this->travelTo(now('UTC')->setDate(2026, 12, 17)->setTime(10, 0));
        $subjects = User::factory()->count(51)->create();
        $missingSubject = (string) Str::uuid7();
        foreach ($subjects->take(50) as $account) {
            $this->auditCase('console_user_two_factor_reset', $admin->id, $account->id);
        }

        $this->auditCase('future_event', $admin->id, $missingSubject);
        $this->auditCase('console_user_created', null, $missingSubject, ['first_admin' => false]);
        $this->auditCase('portal_access_request.submitted', $admin->id, $missingSubject, ['access_request_id' => 9]);
        $this->auditCase('portal_role_assignment_changed', $admin->id, $missingSubject, ['role_id' => 9], ['attributes' => ['assigned' => 'false']]);
        $this->auditCase('user_status_changed', $admin->id, $missingSubject, changes: $this->difference('is_disabled', true, true));
        $this->auditCase('portal_role_definition_created', $admin->id, $missingSubject, ['role_id' => 9, 'name_changed' => true, 'permissions_changed' => true]);
        $this->auditCase('member_invitation.accepted', $admin->id, $missingSubject);
        $this->auditCase('portal_access_request.resolved', $admin->id, $missingSubject, ['access_request_id' => '9']);
        $this->auditCase('console_user_two_factor_reset', $admin->id, $missingSubject)->update(['causer_type' => 'WrongType']);
        $this->auditCase('console_user_two_factor_reset', $admin->id, $missingSubject)->update(['subject_type' => 'WrongType']);
        $this->auditCase('console_user_two_factor_reset', $admin->id, $missingSubject)->update(['log_name' => 'portal_activity']);
        $this->auditCase('console_user_two_factor_reset', '901', $subjects[0]->id);

        $this->actingAs($admin)->getJson('/api/v1/audit-trail')
            ->assertOk()->assertJsonPath('has_more', false)->assertJsonCount(50, 'data')
            ->assertJsonPath('data.0.subject_user_id', $subjects[49]->id)->assertJsonPath('data.49.subject_user_id', $subjects[0]->id);

        $this->auditCase('console_user_two_factor_reset', $admin->id, $subjects[50]->id);
        $this->getJson('/api/v1/audit-trail')
            ->assertOk()->assertJsonPath('has_more', true)->assertJsonCount(50, 'data')
            ->assertJsonPath('data.0.subject_user_id', $subjects[50]->id)->assertJsonPath('data.49.subject_user_id', $subjects[1]->id);
    }

    /** @return array<string, mixed> */
    private function difference(string $field, bool|int|null $before, bool|int $after): array
    {
        return ['old' => [$field => $before, 'not_allowlisted' => 'synthetic-secret'], 'attributes' => [$field => $after]];
    }

    /** @param array<string, mixed> $props
     * @param  array<string, mixed>  $changes
     */
    private function auditCase(string $event, ?string $actor, ?string $subject, array $props = [], array $changes = []): AuditLog
    {
        $userType = (new User)->getMorphClass();

        return AuditLog::query()->create([
            'log_name' => AuditLogWriter::LOG_NAME,
            'event' => $event,
            'description' => 'synthetic private description',
            'causer_type' => $actor === null ? null : $userType,
            'causer_id' => $actor,
            'subject_type' => $subject === null ? null : $userType,
            'subject_id' => $subject,
            'properties' => $props + ['request_id' => 'synthetic-request-id', 'private_key' => 'synthetic-secret'],
            'attribute_changes' => $changes,
        ]);
    }
}
