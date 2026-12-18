<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\Team;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class TeamAuditProjectionTest extends TestCase
{
    use RefreshDatabase;

    public function test_team_projection_selects_only_scoped_valid_rows_and_redacts_raw_changes(): void
    {
        $admin = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->firstOrFail();
        $db = DB::connection();
        $db->transaction(function () use ($admin, $db, $team): void {
            $write = app(AuditLogWriter::class);
            $where = ['role_id' => 101, 'private' => 'synthetic@example.test'];
            $subject = $admin->id;
            $write->record($db, $admin->id, null, 'team_role_created', 'Created', ['old' => [], 'attributes' => [
                'name' => 'private role', 'permissions' => ['private.permission'],
            ]], $where, $team->id);
            $write->record($db, $admin->id, null, 'team_role_updated', 'Updated', [
                'old' => ['name' => 'private role', 'permissions' => ['private.permission'], 'id' => 101, 'is_system' => false],
                'attributes' => ['name' => 'new private role', 'permissions' => ['private.permission', 'private.second']],
            ], $where, $team->id);
            $write->record($db, $admin->id, $subject, 'team_role_assignment_changed', 'Assigned',
                ['old' => ['assigned' => false], 'attributes' => ['assigned' => true]], $where, $team->id);
            foreach ([$team->id, (string) Str::uuid7(), null] as $teamId) {
                $write->record($db, $admin->id, $subject, 'team_member_removed', 'Removed',
                    ['old' => ['member' => true], 'attributes' => ['member' => false]], teamId: $teamId);
            }
            $write->record($db, $admin->id, $subject, 'team_member_removed', 'Malformed',
                ['old' => ['member' => false], 'attributes' => ['member' => true]], teamId: $team->id);
        });

        $this->actingAs($admin)->getJson('/api/v1/audit-trail')->assertOk()->assertJsonCount(0, 'data');
        $request = Request::create("/api/v1/teams/{$team->id}/audit-trail?team_id=21");
        $request->setUserResolver(fn () => $admin);
        $request->attributes->set(Team::class, $team);
        $rows = app(ListAuditTrail::class)(app(AuditTrailEntry::class), $request, app(TeamPermissions::class))->getData(true)['data'];

        $this->assertCount(4, $rows);
        $this->assertSame(['team_member_removed', 'team_role_assignment_changed', 'team_role_updated', 'team_role_created'], array_column($rows, 'event'));
        $this->assertSame('member', $rows[0]['field']);
        $this->assertFalse($rows[0]['after']);
        $this->assertTrue($rows[1]['assigned']);
        $this->assertSame(101, $rows[1]['role_id']);
        $this->assertTrue($rows[2]['name_changed']);
        $this->assertTrue($rows[2]['permissions_changed']);
        $this->assertSame(1, $rows[2]['before']);
        $this->assertSame(2, $rows[2]['after']);
        $this->assertNull($rows[3]['before']);
        $this->assertStringNotContainsString('private', json_encode($rows, JSON_THROW_ON_ERROR));
    }

    public function test_admission_history_preserves_authenticated_targets_and_anonymous_decline(): void
    {
        $admin = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->firstOrFail();
        $db = DB::connection();
        $db->transaction(function () use ($admin, $db, $team): void {
            $otherTeam = (string) Str::uuid7();
            $deletedId = (string) Str::uuid7();
            $writer = app(AuditLogWriter::class);
            $id = $admin->id;
            $extra = ['request_id' => str_repeat('a', 32), 'token_digest' => 'secret', 'recipient_email' => 'private@example.test'];

            foreach ([
                ['team_invitation_issued', $id, null, ['issuer_scope' => 'instance'], $team->id],
                ['team_invitation_accepted', $id, $id, [], $team->id],
                ['team_invitation_declined', null, null, [], $team->id],
                ['team_member_added', $id, $deletedId, [], $team->id],
                ['team_invitation_accepted', $id, $deletedId, [], $team->id],
                ['team_invitation_declined', $id, null, [], $team->id],
                ['team_invitation_issued', $id, null, ['issuer_scope' => 'unknown'], $team->id],
                ['team_member_added', $id, $deletedId, [], $otherTeam],
                ['team_member_added', $id, $deletedId, [], null],
            ] as [$event, $actor, $subject, $properties, $teamId]) {
                $writer->record($db, $actor, $subject, $event, 'Test admission', properties: $properties + $extra, teamId: $teamId);
            }
        });

        $this->actingAs($admin)->getJson('/api/v1/audit-trail')->assertOk()->assertJsonCount(0, 'data');
        $request = Request::create("/api/v1/teams/{$team->id}/audit-trail?team_id=21");
        $request->setUserResolver(fn () => $admin);
        $request->attributes->set(Team::class, $team);
        $rows = app(ListAuditTrail::class)(app(AuditTrailEntry::class), $request, app(TeamPermissions::class))->getData(true)['data'];

        $this->assertSame(['team_member_added', 'team_invitation_declined', 'team_invitation_accepted', 'team_invitation_issued'], array_column($rows, 'event'));
        $this->assertSame([$admin->id, null, $admin->id, $admin->id], array_column($rows, 'actor_id'));
        $this->assertSame([null, null, $admin->id, null], array_column($rows, 'subject_user_id'));
        $this->assertSame('instance', $rows[3]['issuer_scope']);
        $this->assertStringNotContainsString('private', json_encode($rows, JSON_THROW_ON_ERROR));
        $this->assertStringNotContainsString('secret', json_encode($rows, JSON_THROW_ON_ERROR));
        $this->assertStringNotContainsString('request_id', json_encode($rows, JSON_THROW_ON_ERROR));
    }
}
