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

    public function test_accounts_have_one_uuid_primary_key_for_storage_and_http(): void
    {
        $actor = $this->createPortalAdmin();
        $member = User::factory()->create(['name' => 'UUID fixture']);
        $this->assertIsString($member->id);
        $this->assertFalse(\Illuminate\Support\Facades\Schema::hasColumn('users', 'public_id'));
        $this->assertTrue(PublicIds::valid($member->id));
        $this->assertNotSame($actor->id, $member->id);

        $this->actingAs($actor)->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.id', $actor->id);
        $this->getJson('/api/v1/users?q=UUID+fixture')->assertOk()->assertJsonPath('data.0.id', $member->id);
        $this->getJson('/api/v1/users/'.$member->id)->assertOk()->assertJsonPath('data.id', $member->id);
        $this->getJson('/api/v1/users/123')->assertNotFound();
        $this->getJson('/api/v1/users/status-history?user_id=123')->assertUnprocessable()->assertJsonValidationErrors('user_id');

        config(['session.driver' => 'database', 'session.connection' => null]);

        $this->withoutMiddleware(RequireXsrfToken::class);
        $path = '/api/v1/users/'.$member->id.'/status';
        $body = ['is_disabled' => true, 'status_revision' => 0, 'reason' => 'administrative', 'reason_detail' => 'Fixture review'];
        $this->patchJson($path, $body, ['X-Expected-Account' => '123'])->assertConflict();
        $this->patchJson($path, $body, ['X-Expected-Account' => $actor->id])->assertOk()->assertJsonPath('data.id', $member->id);
        $this->assertDatabaseHas('users', ['id' => $member->id, 'is_disabled' => true]);
        $this->assertDatabaseHas('audit_log', ['causer_id' => $actor->id, 'subject_id' => $member->id, 'event' => 'user_status_changed']);

        $this->expectException(LogicException::class);
        $member->forceFill(['id' => (string) Str::uuid7()])->save();
    }

    public function test_team_scope_still_requires_permission_and_uses_public_identifiers(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $actor = $this->createPortalAdmin();
        $team = Team::query()->where('slug', 'default')->sole();
        // Ensure the fixture has the installed team membership used by the directory filter.
        DB::table('team_memberships')->insertOrIgnore(['team_id' => $team->id, 'user_id' => $actor->id]);

        $this->actingAs($actor)->getJson('/api/v1/teams/'.$team->id.'/users')->assertOk()
            ->assertJsonPath('data.0.id', $actor->id);
        $this->getJson('/api/v1/teams/123/users')->assertNotFound();
        $this->getJson('/api/v1/users?team_id='.$team->id)->assertOk()
            ->assertJsonPath('meta.teams.0.id', $team->id);
        $this->getJson('/api/v1/users?team_id=123')->assertUnprocessable();
        $this->actingAs(User::factory()->create())->getJson('/api/v1/teams/'.$team->id.'/users')->assertNotFound();
    }
}
