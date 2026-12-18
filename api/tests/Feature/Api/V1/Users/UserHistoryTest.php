<?php

namespace Tests\Feature\Api\V1\Users;

use App\Actions\Users\AssistUserEmailVerification;
use App\Actions\Users\EndUserSessions;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class UserHistoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_directory_read_and_event_permissions_are_checked_independently(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Operator']);
        $target = User::factory()->create();
        $unrelated = User::factory()->create();
        $path = $this->path($target);
        $change = ['old' => ['is_disabled' => false], 'attributes' => ['is_disabled' => true, 'unrelated' => 'not returned']];
        $status = $this->entry($admin, $target, 'user_status_changed', ['reason' => 'security', 'reason_detail' => 'Review complete.'], $change);
        $sessions = $this->entry($admin, $target, EndUserSessions::AUDIT_EVENT, ['request_id' => 'not returned', 'reason' => 'Operator note.', 'sessions_ended' => 0]);
        $verification = $this->entry($admin, $target, AssistUserEmailVerification::AUDIT_EVENT, ['request_id' => 'not returned']);
        $team = (string) \Illuminate\Support\Str::uuid7();
        $this->entry($admin, $target, 'team_member_added', ['unrelated' => 'not returned'], team: $team);
        $this->entry($admin, $target, 'user_status_changed', [], $change, team: $team);
        $this->entry($admin, $unrelated, 'user_status_changed', [], $change);
        $this->entry($admin, $target, 'unsupported_event', ['unrelated' => 'not returned']);

        $this->getJson($path)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        $this->actingAs($target, 'web')->getJson($path)->assertForbidden();
        $this->actingAs($admin, 'web')->getJson($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson([
            'data' => [
                $this->visible($verification, 'verification_requested', 'security'),
                $this->visible($sessions, 'sessions_ended', 'security') + ['reason_detail' => 'Operator note.', 'sessions_ended' => 0],
                $this->visible($status, 'status_changed', 'directory') + ['reason' => 'security', 'reason_detail' => 'Review complete.',
                    'changes' => [['field' => 'is_disabled', 'before' => false, 'after' => true]]],
            ],
            'meta' => ['next_cursor' => null],
        ]);

        $this->removePermissions([PermissionCatalog::CHANGE_MEMBER_STATUS, PermissionCatalog::READ_AUDIT_TRAIL]);
        $this->actingAs($admin->fresh(), 'web')->getJson($path)->assertOk()
            ->assertJsonPath('data.1.sessions_ended', 0)->assertJsonMissingPath('data.1.reason_detail')
            ->assertJsonPath('data.2.changes.0.after', true)->assertJsonMissingPath('data.2.reason_detail');

        $this->removePermissions([PermissionCatalog::END_USER_SESSIONS, PermissionCatalog::RESEND_USER_VERIFICATION]);
        $this->actingAs($admin->fresh(), 'web')->getJson($path)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $status);
        $this->removePermissions([PermissionCatalog::READ_USERS]);
        $this->actingAs($admin->fresh(), 'web')->getJson($path)->assertForbidden();
    }

    public function test_cursor_is_bound_to_actor_account_and_event_scope_and_keeps_equal_dates_stable(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Operator']);
        $otherAdmin = $this->createPortalAdmin();
        $target = User::factory()->create();
        $otherTarget = User::factory()->create();
        $ids = [];
        for ($index = 0; $index < 27; $index++) {
            $ids[] = $this->entry($admin, $target, 'user_status_changed', changes: ['old' => ['is_disabled' => 'false'], 'attributes' => ['is_disabled' => 1]]);
        }

        $path = $this->path($target);
        $first = $this->actingAs($admin, 'web')->getJson($path)->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonMissingPath('data.0.changes');
        $cursor = $first->json('meta.next_cursor');
        $this->assertIsString($cursor);
        $query = '?cursor='.urlencode($cursor);
        $this->assertSame(array_slice(array_reverse($ids), 0, 25), array_column($first->json('data'), 'id'));
        $last = $this->getJson($path.$query)->assertOk()->assertJsonPath('meta.next_cursor', null);
        $this->assertSame([$ids[1], $ids[0]], array_column($last->json('data'), 'id'));
        $this->getJson($this->path($otherTarget).$query)->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $this->getJson($path.'?cursor=mistyped')->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $this->actingAs($otherAdmin, 'web')->getJson($path.$query)->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $this->removePermissions([PermissionCatalog::RESEND_USER_VERIFICATION]);
        $this->actingAs($admin->fresh(), 'web')->getJson($path.$query)->assertUnprocessable()->assertJsonValidationErrors('cursor');
    }

    private function path(User $user): string
    {
        return '/api/v1/users/'.$user->id.'/history';
    }

    private function visible(int $id, string $event, string $context): array
    {
        return ['id' => $id, 'event' => $event, 'context' => $context, 'actor_name' => 'Operator', 'occurred_at' => '2026-12-14T13:00:00Z'];
    }

    private function removePermissions(array $permissions): void
    {
        DB::table('role_has_permissions')->whereIn('permission_id', DB::table('permissions')->whereIn('name', $permissions)->select('id'))->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    private function entry(User $actor, User $target, string $event, array $properties = [], array $changes = [], ?string $team = null): int
    {
        return DB::table('audit_log')->insertGetId([
            'log_name' => 'portal_audit', 'event' => $event, 'description' => 'not returned', 'team_id' => $team,
            'causer_type' => $actor->getMorphClass(), 'causer_id' => $actor->id, 'subject_type' => $target->getMorphClass(), 'subject_id' => $target->id,
            'attribute_changes' => json_encode($changes, JSON_THROW_ON_ERROR), 'properties' => json_encode($properties, JSON_THROW_ON_ERROR),
            'created_at' => '2026-12-14 13:00:00',
        ]);
    }
}
