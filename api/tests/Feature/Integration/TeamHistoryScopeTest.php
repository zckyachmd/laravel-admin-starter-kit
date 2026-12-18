<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Activity\ListActivity;
use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Middleware\ResolveTeamContext;
use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\Team;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Activity\VisitModule;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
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
        $this->getJson($teamUrl)->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.actor_name');
        $this->getJson($teamUrl.'&cursor='.urlencode($first->json('next_cursor')))
            ->assertUnprocessable()->assertJsonValidationErrors('cursor');
    }
}
