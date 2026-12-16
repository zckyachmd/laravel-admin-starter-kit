<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Audit\ListAuditTrail;
use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\Team;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\AuditLogWriter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class TeamHistoryScopeTest extends TestCase
{
    use RefreshDatabase;

    public function test_instance_history_ignores_supplied_team_and_separates_visits_and_audit(): void
    {
        $admin = $this->createPortalAdmin();
        $recorder = app(ActivityRecorder::class);
        $id = str_repeat('a', 32);
        $recorder->moduleVisited($admin, 'dashboard', $id, teamId: 20);
        $recorder->moduleVisited($admin, 'dashboard', $id, teamId: 21);
        $recorder->moduleVisited($admin, 'dashboard', $id);
        $recorder->moduleVisited($admin, 'dashboard', $id, teamId: 20);

        $this->assertDatabaseCount('activity_log', 3);
        $this->actingAs($admin)->getJson('/api/v1/activity?kind=visits&team_id=20')
            ->assertOk()->assertJsonCount(1, 'data');

        $connection = DB::connection();
        $connection->transaction(function () use ($admin, $connection): void {
            foreach ([null, 20, 21] as $teamId) {
                app(AuditLogWriter::class)->record($connection, $admin->id, $admin->id,
                    'web_push_preference_changed', 'Synthetic change',
                    ['old' => ['web_push_enabled' => $teamId === 20], 'attributes' => ['web_push_enabled' => $teamId !== 20]], teamId: $teamId);
            }
        });
        $this->assertDatabaseCount('audit_log', 3);
        $this->getJson('/api/v1/audit-trail?team_id=20')->assertOk()->assertJsonCount(1, 'data');

        // Future route must attach this server-side after membership + history authorization.
        $request = Request::create('/api/v1/teams/20/audit-trail?team_id=21');
        $team = new Team;
        $team->setAttribute('id', 20);
        $request->attributes->set(Team::class, $team);
        $response = app(ListAuditTrail::class)(app(AuditTrailEntry::class), $request);
        $this->assertCount(1, $response->getData(true)['data']);
        $this->assertFalse($response->getData(true)['data'][0]['after']);

    }
}
