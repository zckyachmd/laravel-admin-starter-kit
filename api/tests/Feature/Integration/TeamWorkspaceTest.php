<?php

namespace Tests\Feature\Integration;

use App\Actions\Teams\ManageTeamLifecycle;
use App\Http\Middleware\RequireXsrfToken;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\TeamPermissions;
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

        $this->actingAs($candidate)->withHeader('X-Expected-Account', (string) $candidate->id)->getJson('/api/v1/auth/session')->assertForbidden();
        config(['auth.access.team_workspace_enabled' => true]);
        Route::prefix('api/v1/auth')->middleware('web')->group(base_path('routes/api/v1/auth.php'));
        $this->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonPath('data.teams', [['id' => $first, 'name' => 'Design'], ['id' => $second, 'name' => 'Support']])
            ->assertJsonPath('data.active_team_id', $first);
        $this->withoutMiddleware(RequireXsrfToken::class)
            ->putJson('/api/v1/auth/team', ['team_id' => $foreign])->assertForbidden();
        $this->putJson('/api/v1/auth/team', ['team_id' => $second], ['X-Expected-Account' => (string) ($candidate->id + 1)])
            ->assertConflict()->assertSessionMissing('active_team_id');
        $this->putJson('/api/v1/auth/team', ['team_id' => $second])->assertOk()
            ->assertJsonPath('data.navigation.users', true)
            ->assertJsonPath('data.navigation.settings', false)
            ->assertJsonPath('data.navigation.diagnostics', false)
            ->assertJsonPath('data.active_team_id', $second)->assertSessionHas('active_team_id', $second);
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $second);

        DB::table('team_memberships')->where('team_id', $second)->where('user_id', $candidate->id)->delete();
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $first);
        $this->putJson('/api/v1/auth/team', ['team_id' => $second])->assertForbidden();
    }
}
