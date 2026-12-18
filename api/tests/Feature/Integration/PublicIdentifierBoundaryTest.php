<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\RequireXsrfToken;
use App\Models\Team;
use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use LogicException;
use Tests\TestCase;

final class PublicIdentifierBoundaryTest extends TestCase
{
    use RefreshDatabase;

    public function test_account_identifiers_are_public_at_http_boundaries_and_numeric_in_storage(): void
    {
        $actor = $this->createPortalAdmin();
        $member = User::factory()->create(['name' => 'UUID fixture']);
        $this->assertIsInt($member->id);
        $this->assertTrue(PublicIds::valid($member->public_id));
        $this->assertNotSame($actor->public_id, $member->public_id);

        $this->actingAs($actor)->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.id', $actor->public_id);
        $this->getJson('/api/v1/users?q=UUID+fixture')->assertOk()->assertJsonPath('data.0.id', $member->public_id);
        $this->getJson('/api/v1/users/'.$member->public_id)->assertOk()->assertJsonPath('data.id', $member->public_id);
        $this->getJson('/api/v1/users/'.$member->id)->assertNotFound();
        $this->getJson('/api/v1/users/status-history?user_id='.$member->id)->assertUnprocessable()->assertJsonValidationErrors('user_id');

        config(['session.driver' => 'database', 'session.connection' => null]);

        $this->withoutMiddleware(RequireXsrfToken::class);
        $path = '/api/v1/users/'.$member->public_id.'/status';
        $body = ['is_disabled' => true, 'status_revision' => 0, 'reason' => 'administrative', 'reason_detail' => 'Fixture review'];
        $this->patchJson($path, $body, ['X-Expected-Account' => (string) $actor->id])->assertConflict();
        $this->patchJson($path, $body, ['X-Expected-Account' => $actor->public_id])->assertOk()->assertJsonPath('data.id', $member->public_id);
        $this->assertDatabaseHas('users', ['id' => $member->id, 'public_id' => $member->public_id, 'is_disabled' => true]);
        $this->assertDatabaseHas('audit_log', ['causer_id' => $actor->id, 'subject_id' => $member->id, 'event' => 'user_status_changed']);

        $this->expectException(LogicException::class);
        $member->forceFill(['public_id' => (string) Str::uuid7()])->save();
    }

    public function test_team_scope_still_requires_permission_and_uses_public_identifiers(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $actor = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->sole();
        // Ensure the fixture has the installed team membership used by the directory filter.
        DB::table('team_memberships')->insertOrIgnore(['team_id' => $team->id, 'user_id' => $actor->id]);

        $this->actingAs($actor)->getJson('/api/v1/teams/'.$team->public_id.'/users')->assertOk()
            ->assertJsonPath('data.0.id', $actor->public_id);
        $this->getJson('/api/v1/teams/'.$team->id.'/users')->assertNotFound();
        $this->getJson('/api/v1/users?team_id='.$team->public_id)->assertOk()
            ->assertJsonPath('meta.teams.0.id', $team->public_id);
        $this->getJson('/api/v1/users?team_id='.$team->id)->assertUnprocessable();
        $this->actingAs(User::factory()->create())->getJson('/api/v1/teams/'.$team->public_id.'/users')->assertNotFound();
    }
}
