<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Activity\ListActivity;
use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Middleware\ResolveTeamContext;
use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Activity\VisitModule;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class TeamHistoryScopeTest extends TestCase
{
    use RefreshDatabase;

    public function test_instance_history_ignores_supplied_team_and_separates_visits_and_audit(): void
    {
        $admin = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->firstOrFail();
        $recorder = app(ActivityRecorder::class);
        $id = str_repeat('a', 32);
        $otherTeam = (string) Str::uuid7();
        $recorder->moduleVisited($admin, VisitModule::Dashboard, $id, teamId: $team->id);
        $recorder->moduleVisited($admin, VisitModule::Dashboard, $id, teamId: $otherTeam);
        $recorder->moduleVisited($admin, VisitModule::Dashboard, $id);
        $recorder->moduleVisited($admin, VisitModule::Dashboard, $id, teamId: $team->id);

        $this->assertDatabaseCount('activity_log', 3);
        $this->actingAs($admin)->getJson('/api/v1/activity?kind=visits&team_id=20')
            ->assertOk()->assertJsonCount(1, 'data');

        $connection = DB::connection();
        $connection->transaction(function () use ($admin, $connection, $team, $otherTeam): void {
            foreach ([null, $team->id, $otherTeam] as $teamId) {
                app(AuditLogWriter::class)->record($connection, $admin->id, $admin->id,
                    'web_push_preference_changed', 'Synthetic change',
                    ['old' => ['web_push_enabled' => $teamId === $team->id], 'attributes' => ['web_push_enabled' => $teamId !== $team->id]], teamId: $teamId);
            }
        });
        $this->assertDatabaseCount('audit_log', 3);
        $this->getJson('/api/v1/audit-trail?team_id=20')->assertOk()->assertJsonCount(1, 'data');

        // Future route must attach this server-side after membership + history authorization.
        $request = Request::create("/api/v1/teams/{$team->id}/audit-trail?team_id=21");
        $request->setUserResolver(fn () => $admin);
        $request->attributes->set(Team::class, $team);
        $response = app(ListAuditTrail::class)(app(AuditTrailEntry::class), $request, app(TeamPermissions::class));
        $this->assertCount(1, $response->getData(true)['data']);
        $this->assertFalse($response->getData(true)['data'][0]['after']);

    }

    public function test_instance_cursor_cannot_be_used_in_team_history(): void
    {
        $admin = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->sole();
        $row = [
            'log_name' => ActivityRecorder::ACTIVITY, 'event' => ActivityRecorder::MODULE_VISITED,
            'description' => 'Visit', 'causer_type' => $admin->getMorphClass(), 'causer_id' => $admin->id,
            'created_at' => now('UTC')->startOfSecond(), 'properties' => '{"module":"dashboard"}',
        ];
        DB::table('activity_log')->insert(array_fill(0, 51, $row));
        DB::table('activity_log')->insert($row + ['team_id' => $team->id]);
        Route::get('/api/fixture/teams/{team}/activity', ListActivity::class)
            ->middleware(['web', 'auth:web', ResolveTeamContext::class]);

        $first = $this->actingAs($admin)->getJson('/api/v1/activity?kind=visits')->assertOk()
            ->assertJsonCount(50, 'data')->assertJsonPath('has_more', true);
        $teamUrl = "/api/fixture/teams/{$team->id}/activity?kind=visits";
        $this->getJson($teamUrl)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.actor_name', $admin->name);
        $this->getJson($teamUrl.'&cursor='.urlencode($first->json('next_cursor')))
            ->assertUnprocessable()->assertJsonValidationErrors('cursor');
    }

    public function test_team_activity_reuses_scoped_audit_actions_without_raw_properties_or_global_rows(): void
    {
        $admin = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->sole();
        $member = User::factory()->create(['name' => 'Visible Team Member']);
        $team->members()->attach($member);
        $outsider = User::factory()->create(['name' => 'Nonmember Operator']);
        $role = Role::query()->create(['name' => 'activity-reviewer', 'team_id' => $team->id, 'guard_name' => 'web']);
        $role->givePermissionTo(['portal.access', 'activity.read']);
        DB::table('model_has_roles')->insert([
            'team_id' => $team->id, 'role_id' => $role->id, 'model_type' => $member->getMorphClass(), 'model_id' => $member->id,
        ]);
        $outside = (string) Str::uuid7();
        $connection = DB::connection();
        $connection->transaction(function () use ($admin, $team, $member, $outsider, $outside, $connection): void {
            $audit = app(AuditLogWriter::class);
            foreach ([$team->id, $outside, null] as $teamId) {
                $audit->record($connection, $admin->id, $member->id, 'team_role_assignment_changed', 'Synthetic assignment',
                    ['old' => ['assigned' => false], 'attributes' => ['assigned' => true]],
                    ['role_id' => 3, 'request_id' => 'not-published', 'url' => 'https://outside.example/?token=private'], teamId: $teamId);
            }
            $audit->record($connection, $outsider->id, $member->id, 'team_member_added', 'Synthetic nonmember action', teamId: $team->id);
            $audit->record($connection, $admin->id, null, 'team_invitation_issued', 'Synthetic instance invite',
                properties: ['issuer_scope' => 'instance'], teamId: $team->id);
            $audit->record($connection, $admin->id, $member->id, 'team_ownership_transfer_requested', 'Synthetic private request',
                teamId: $team->id);
        });

        Route::get('/api/fixture/teams/{team}/activity', ListActivity::class)
            ->middleware(['web', 'auth:web', ResolveTeamContext::class]);
        $endpoint = "/api/fixture/teams/{$team->id}/activity";
        $this->actingAs($admin)->getJson($endpoint.'?kind=actions')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.module', 'roles')
            ->assertJsonPath('data.0.event', 'team_role_assignment_changed')
            ->assertJsonPath('data.0.subject_name', 'Visible Team Member')
            ->assertJsonPath('data.0.changes.0', ['field' => 'assigned', 'before' => false, 'after' => true])
            ->assertJsonMissingPath('data.0.subject_user_id')
            ->assertDontSee('not-published')->assertDontSee('outside.example')->assertDontSee('token=private');
        $this->getJson($endpoint.'?kind=visits')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/activity?kind=actions')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($member)->getJson($endpoint.'?kind=actions')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonMissingPath('data.0.actor_name')->assertJsonMissingPath('data.0.subject_name')
            ->assertDontSee('Visible Team Member');
    }
}
