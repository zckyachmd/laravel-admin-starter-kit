<?php

namespace Tests\Feature\Integration;

use App\Actions\Teams\ManageTeamLifecycle;
use App\Http\Middleware\RequireXsrfToken;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\Access\TeamSelectionCookie;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamWorkspaceTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_operator_can_initialize_and_archive_a_team_without_promoting_its_admin_globally(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $candidate = User::factory()->create();
        $other = User::factory()->create();
        $options = ['action' => 'create', '--slug' => 'design', '--name' => 'Design', '--admin-id' => $candidate->id];
        $this->artisan('team:manage', $options)->expectsOutputToContain('maintenance mode')->assertFailed();
        $this->assertDatabaseMissing('teams', ['slug' => 'design']);
        $maintenance = app()->maintenanceMode();
        $maintenance->activate([]);
        try {
            $this->artisan('team:manage', $options)->assertSuccessful();
            $team = Team::query()->where('slug', 'design')->sole();
            $this->assertFalse($candidate->refresh()->is_admin);
            $this->assertTrue(app(TeamPermissions::class)->allows($candidate, $team->id));
            $this->artisan('team:manage', [
                'action' => 'appoint', '--team-id' => $team->id, '--admin-id' => $other->id,
            ])->assertSuccessful();
            $this->assertTrue(app(TeamPermissions::class)->allows($other, $team->id));
            $default = Team::query()->where('slug', 'default')->sole();
            $this->artisan('team:manage', ['action' => 'archive', '--team-id' => $default->id])->assertFailed();
            $this->artisan('team:manage', ['action' => 'archive', '--team-id' => $team->id])->assertSuccessful();
            $this->assertFalse(app(TeamPermissions::class)->allows($candidate, $team->id));
            $this->assertDatabaseHas('team_memberships', ['team_id' => $team->id, 'user_id' => $candidate->id]);
            $this->assertDatabaseHas('audit_log', ['event' => 'team_archived', 'properties->team_id' => $team->id]);
        } finally {
            $maintenance->deactivate();
        }
    }

    public function test_team_workspace_bootstrap_and_selection_do_not_grant_access_or_restore_revoked_membership(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $candidate = User::factory()->create();
        $unrelated = User::factory()->create();
        $maintenance = app()->maintenanceMode();
        $maintenance->activate([]);
        try {
            $service = app(ManageTeamLifecycle::class);
            $first = $service->create('design', 'Design', $candidate->id);
            $second = $service->create('support', 'Support', $candidate->id);
            $foreign = $service->create('ops', 'Ops', $unrelated->id);
        } finally {
            $maintenance->deactivate();
        }

        $this->actingAs($candidate)->withCredentials()->withHeader('X-Expected-Account', $candidate->public_id)->getJson('/api/v1/auth/session')->assertForbidden();
        config(['auth.access.team_workspace_enabled' => true]);
        Route::prefix('api/v1/auth')->middleware('web')->group(base_path('routes/api/v1/auth.php'));
        $this->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonPath('data.teams', [['id' => $this->teamPublicId($first), 'name' => 'Design'], ['id' => $this->teamPublicId($second), 'name' => 'Support']])
            ->assertJsonPath('data.active_team_id', $this->teamPublicId($first));
        $this->withoutMiddleware(RequireXsrfToken::class)
            ->putJson('/api/v1/auth/team', ['team_id' => $this->teamPublicId($foreign)])->assertForbidden();
        $this->putJson('/api/v1/auth/team', ['team_id' => $this->teamPublicId($second)], ['X-Expected-Account' => (string) \Illuminate\Support\Str::uuid7()])
            ->assertConflict()->assertCookieMissing(TeamSelectionCookie::NAME);
        config(['session.secure' => true]);
        $selection = $this->putJson('/api/v1/auth/team', ['team_id' => $this->teamPublicId($second)])->assertOk()
            ->assertJsonPath('data.navigation.users', true)
            ->assertJsonPath('data.navigation.settings', false)
            ->assertJsonPath('data.navigation.diagnostics', false)
            ->assertJsonPath('data.active_team_id', $this->teamPublicId($second))->assertSessionMissing('active_team_id');
        $cookie = $selection->getCookie(TeamSelectionCookie::NAME, false);
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertTrue($cookie->isSecure());
        $this->assertSame('strict', $cookie->getSameSite());
        $this->assertNull($cookie->getDomain());
        $this->assertSame('/api/v1/auth', $cookie->getPath());
        $this->assertNull(json_decode($cookie->getValue(), true), 'The selector must be encrypted by Laravel.');
        $session = config('session.cookie');
        $sessionCookie = $selection->getCookie($session, false)->getValue();
        $this->withUnencryptedCookies([$session => $sessionCookie, TeamSelectionCookie::NAME => $cookie->getValue()]);
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($second))
            ->assertCookieMissing(TeamSelectionCookie::NAME);
        // A stale value in the ordinary session payload cannot override the dedicated selector.
        $this->withSession(['active_team_id' => $first]);
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($second));
        $this->withUnencryptedCookie(TeamSelectionCookie::NAME, 'malformed fixture');
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($first));
        $this->withUnencryptedCookie(TeamSelectionCookie::NAME, $cookie->getValue());
        $this->travel((int) config('session.lifetime') + 1)->minutes();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($first));
        $this->travelBack();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($second));

        // A valid old cookie must not select a team after another session is started.
        $this->withUnencryptedCookie($session, 'rotated fixture session');
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($first));
        $this->withUnencryptedCookie($session, $sessionCookie);
        $instanceAdmin = User::query()->where('is_admin', true)->sole();
        $this->actingAs($instanceAdmin)->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonPath('data.active_team_id', null);
        $this->actingAs($candidate);
        DB::table('team_memberships')->where('team_id', $second)->where('user_id', $candidate->id)->delete();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $this->teamPublicId($first));
        $this->putJson('/api/v1/auth/team', ['team_id' => $this->teamPublicId($second)])->assertForbidden();
    }
}
