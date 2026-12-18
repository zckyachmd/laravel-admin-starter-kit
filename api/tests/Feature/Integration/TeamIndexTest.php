<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\RequireXsrfToken;
use App\Models\User;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class TeamIndexTest extends TestCase
{
    use RefreshDatabase;

    public function test_instance_observers_can_page_and_sort_active_teams_without_personal_data(): void
    {
        config(['auth.access.team_workspace_enabled' => true]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $observer = $this->createPortalAdmin(['name' => 'Fixture Owner']);
        $member = User::factory()->create();
        $a = $this->insertTeamFixture(['name' => 'Sample Alpha', 'slug' => 'sample-a']);
        $b = $this->insertTeamFixture(['name' => 'Sample Beta', 'slug' => 'sample-b']);
        $archived = $this->insertTeamFixture(['name' => 'Sample Archived', 'slug' => 'sample-archived', 'archived_at' => now()]);
        DB::table('team_memberships')->insert(['team_id' => $b, 'user_id' => $member->id]);

        $path = '/api/v1/teams';
        $this->getJson($path)->assertUnauthorized();
        $this->actingAs($member)->getJson($path)->assertForbidden();
        $this->actingAs($observer)->getJson($path.'?q=sample&status=active&sort=members_desc&per_page=1')->assertOk()
            ->assertExactJson(['data' => [['id' => $b, 'name' => 'Sample Beta', 'description' => null, 'owner' => null, 'status' => 'active', 'member_count' => 1]],
                'meta' => ['current_page' => 1, 'last_page' => 2, 'per_page' => 1, 'total' => 2, 'can_create' => true, 'summary' => ['active' => 3, 'archived' => 1]]]);
        $this->getJson($path.'?q=sample&status=active&sort=members_asc')->assertOk()->assertJsonPath('data.0.id', $a);
        $this->getJson($path.'?q=sample&status=active&sort=owner_desc&page=2&per_page=1')->assertOk()->assertJsonPath('data.0.id', $b);
        $this->getJson($path.'?q=%25')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($path.'?sort=unknown')->assertUnprocessable();
        $this->getJson($path.'?q=sample&sort=status_asc&per_page=1')->assertOk()->assertJsonPath('data.0.id', $a);
        $this->getJson($path.'?q=sample&sort=status_asc&per_page=1&page=3')->assertOk()->assertJsonPath('data.0.id', $archived);
        $this->getJson($path.'?q=sample&sort=status_desc&per_page=1')->assertOk()->assertJsonPath('data.0.id', $archived);
        $this->getJson($path.'?status=archived')->assertOk()->assertJsonPath('data.0.status', 'archived');
        $observerOnly = User::factory()->create();
        DB::transaction(fn () => app(PortalPermissions::class)->grant($observerOnly, PlatformRoles::APP_ADMIN));
        $this->actingAs($observerOnly)->getJson($path)->assertOk()->assertJsonPath('meta.can_create', false);
        $this->withoutMiddleware(RequireXsrfToken::class);
        $this->postJson($path, ['name' => 'Denied'], ['X-Expected-Account' => $observerOnly->id])->assertForbidden();
        $this->actingAs($observer)->postJson($path, ['name' => 'Stale'])->assertConflict();
        $created = $this->postJson($path, ['name' => 'Created', 'description' => 'Fixture only.', 'owner_user_id' => $member->id],
            ['X-Expected-Account' => $observer->id])->assertCreated()->assertJsonPath('data.owner.id', $observer->id)->json('data.id');
        $this->postJson($path, ['name' => ' cReAtEd '], ['X-Expected-Account' => $observer->id])
            ->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->assertDatabaseHas('teams', ['id' => $created, 'owner_user_id' => $observer->id]);
        $this->assertDatabaseHas('team_memberships', ['team_id' => $created, 'user_id' => $observer->id]);
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $created, 'user_id' => $member->id]);
        $this->getJson($path.'?sort=owner_desc')->assertOk()->assertJsonPath('data.0.id', $created);
        $this->getJson($path.'?q=fixture+owner&status=active')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $created);
        $this->getJson($path.'?q=fixture+owner&status=archived')->assertOk()->assertJsonCount(0, 'data');

    }

    public function test_existing_install_sync_only_adds_the_reserved_platform_grant(): void
    {
        $this->createPortalAdmin();
        $permission = DB::table('permissions')->where('name', 'teams.create')->value('id');
        DB::table('role_has_permissions')->where('permission_id', $permission)->delete();
        DB::table('permissions')->where('id', $permission)->delete();
        $before = DB::table('platform_role_assignments')->get()->all();

        $this->artisan('sync:access')->assertSuccessful();

        $this->assertEquals($before, DB::table('platform_role_assignments')->get()->all());
        $this->assertSame(['super-admin'], DB::table('role_has_permissions as grants')
            ->join('roles', 'roles.id', '=', 'grants.role_id')
            ->join('permissions', 'permissions.id', '=', 'grants.permission_id')
            ->where('permissions.name', 'teams.create')->pluck('roles.name')->all());
    }
}
