<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\RequireXsrfToken;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\TeamSelectionCookie;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\Support\RequestsDirectoryExports;
use Tests\TestCase;

final class TeamObserverTest extends TestCase
{
    use FreshPermissionSchema;
    use RequestsDirectoryExports;

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, static function ($app): void {
            $app['config']->set([
                'permission.teams' => true, 'auth.access.team_workspace_enabled' => true,
                'auth.access.team_member_admission_allowed' => true,
                'auth.access.role_definitions_allowed' => true, 'auth.access.role_assignments_allowed' => true,
            ]);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_super_admin_manages_app_definitions_without_using_or_changing_team_roles(): void
    {
        $this->migratePermissionSchema();
        $password = 'Synthetic application role QA password';
        $admin = $this->createPortalAdmin(['password' => $password]);
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $role = Role::query()->create(['team_id' => $team, 'name' => 'team-only-editor', 'guard_name' => 'web']);
        $teamPath = "/api/v1/teams/{$team}/roles";
        $appPath = '/api/v1/access/roles';
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id);

        $this->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonPath('data.active_team_id', null)->assertJsonPath('data.navigation.roles', true);
        $this->getJson($appPath)->assertOk()->assertJsonCount(2, 'data.roles')
            ->assertJsonPath('data.roles.0.name', PlatformRoles::APP_ADMIN)
            ->assertJsonPath('data.roles.0.assigned_users_count', 0)
            ->assertJsonPath('data.roles.1.name', PlatformRoles::SUPER_ADMIN)
            ->assertJsonPath('data.roles.1.is_system', true)
            ->assertJsonPath('data.roles.1.assigned_users_count', 1)
            ->assertDontSee('team-only-editor');
        $globalRole = $this->postJson($appPath, [
            'name' => 'team-only-editor', 'permissions' => ['users.read'], 'password' => $password,
        ])->assertCreated()->assertJsonPath('data.is_system', false)->json('data.id');
        $this->assertDatabaseHas('roles', ['id' => $globalRole, 'team_id' => null, 'name' => 'team-only-editor']);
        $this->assertDatabaseHas('roles', ['id' => $role->id, 'team_id' => $team, 'name' => 'team-only-editor']);
        $this->assertDatabaseMissing('model_has_roles', ['role_id' => $globalRole]);
        $this->assertDatabaseMissing(PlatformRoles::ASSIGNMENTS, ['role_id' => $globalRole]);

        $payload = ['name' => 'app-only-reviewer', 'permissions' => ['users.read'], 'password' => $password];
        $match = ['If-Match' => '"0"'];
        $this->patchJson($appPath.'/'.$globalRole, $payload, $match)->assertOk()
            ->assertJsonPath('data.name', 'app-only-reviewer');
        $this->patchJson($appPath.'/'.$role->id, $payload, $match)->assertNotFound();
        $systemId = PlatformRoles::registered()->where('name', PlatformRoles::SUPER_ADMIN)->value('id');
        $this->patchJson($appPath.'/'.$systemId, $payload, $match)->assertNotFound();
        $this->getJson($teamPath)->assertOk()->assertDontSee('app-only-reviewer');
        $this->patchJson($teamPath.'/'.$globalRole, $payload, $match)->assertNotFound();

    }

    public function test_team_admin_can_read_their_team_catalog_but_not_application_roles(): void
    {
        $this->migratePermissionSchema();
        $this->createPortalAdmin();
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $teamPath = "/api/v1/teams/{$team}/roles";
        Role::query()->create(['team_id' => null, 'name' => 'app-only-reviewer', 'guard_name' => 'web']);
        $teamAdmin = User::factory()->create();
        $teamAdminRole = Role::query()->where('team_id', $team)->where('name', 'admin')->sole();
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $teamAdmin->id]);
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'role_id' => $teamAdminRole->id,
            'model_id' => $teamAdmin->id, 'model_type' => $teamAdmin->getMorphClass(),
        ]);
        $this->actingAs($teamAdmin)->withHeader('X-Expected-Account', $teamAdmin->id);
        $this->getJson($teamPath)->assertOk()->assertDontSee('app-only-reviewer');
        $this->getJson('/api/v1/access/roles')->assertForbidden();
    }

    public function test_instance_directory_filters_only_team_memberships_actor_can_read_without_observer_access(): void
    {
        $this->migratePermissionSchema();
        $actor = $this->createPortalAdmin();
        $member = User::factory()->create(['name' => 'Synthetic member']);
        $default = DB::table('teams')->where('slug', 'default')->value('id');
        $observer = $this->insertTeamFixture(['slug' => 'observer-only', 'name' => 'Observer only']);
        DB::table('team_memberships')->insert([
            ['team_id' => $default, 'user_id' => $member->id],
            ['team_id' => $observer, 'user_id' => $member->id],
        ]);

        $this->actingAs($actor)->getJson('/api/v1/users?team_id='.$default.'&q=Synthetic')->assertOk()
            ->assertJsonPath('data.0.id', $member->id)->assertJsonCount(1, 'data.0.teams')
            ->assertJsonPath('data.0.teams.0.id', $default)->assertJsonCount(1, 'meta.teams')
            ->assertJsonPath('meta.stats.total', 2);
        $this->getJson('/api/v1/users?team_id='.$observer)->assertNotFound();
        $this->requestDirectoryExport($actor, ['team_id' => $observer, 'format' => 'xlsx'])->assertNotFound();
        $export = $this->requestDirectoryExport($actor, ['team_id' => $default, 'q' => 'Synthetic'])->assertAccepted()->json('data.id');
        $this->runDirectoryExport($export);
        $this->get('/api/v1/users/exports/'.$export.'/download')->assertOk()
            ->assertStreamedContent("\xef\xbb\xbfName,\"Application role\",\"Account status\"\r\n\"Synthetic member\",User,Active\r\n");
    }

    public function test_directory_detail_only_projects_role_names_from_authorized_visible_team_catalogs(): void
    {
        $this->migratePermissionSchema();
        $actor = $this->createPortalAdmin();
        $member = User::factory()->create(['name' => 'Synthetic role detail']);
        $default = DB::table('teams')->where('slug', 'default')->value('id');
        $hidden = $this->insertTeamFixture(['slug' => 'hidden-catalog', 'name' => 'Hidden Catalog']);
        foreach ([$default => 'catalog-visible', $hidden => 'catalog-private'] as $teamId => $name) {
            DB::table('team_memberships')->insert(['team_id' => $teamId, 'user_id' => $member->id]);
            $role = Role::query()->create(['team_id' => $teamId, 'guard_name' => 'web', 'name' => $name]);
            DB::table('model_has_roles')->insert([
                'team_id' => $teamId, 'role_id' => $role->id,
                'model_id' => $member->id, 'model_type' => $member->getMorphClass(),
            ]);
        }

        config(['auth.access.role_definitions_allowed' => true]);
        $this->actingAs($member)->getJson('/api/v1/users/'.$member->id)->assertForbidden();
        $this->actingAs($actor)->getJson('/api/v1/users?q=Synthetic+role+detail')->assertOk()
            ->assertJsonMissingPath('data.0.team_roles');
        $this->getJson('/api/v1/users/'.$member->id)->assertOk()
            ->assertJsonPath('data.team_roles', [['team_id' => $default, 'roles' => ['catalog-visible']]])
            ->assertJsonPath('data.role_manageable_team_ids', [$default])
            ->assertDontSee('catalog-private');
        config(['auth.access.role_definitions_allowed' => false]);
        $this->getJson('/api/v1/users/'.$member->id)->assertOk()->assertJsonMissingPath('data.team_roles')
            ->assertJsonPath('data.role_manageable_team_ids', [$default]);
        config(['auth.access.role_assignments_allowed' => false]);
        $this->getJson('/api/v1/users/'.$member->id)->assertOk()->assertJsonMissingPath('data.role_manageable_team_ids');
    }

    #[DataProvider('platformRoles')]
    public function test_instance_admin_can_observe_the_directory_but_not_join_or_use_member_actions(string $role): void
    {
        $this->migratePermissionSchema();
        $super = $this->createPortalAdmin();
        $admin = $role === PlatformRoles::SUPER_ADMIN ? $super : User::factory()->create();
        if ($role === PlatformRoles::APP_ADMIN) {
            DB::transaction(fn () => app(PortalPermissions::class)->grant($admin, $role));
        }
        $resident = User::factory()->create();
        $outsider = User::factory()->create();
        $team = $this->insertTeamFixture(['slug' => 'engineering', 'name' => 'Engineering']);
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $resident->id]);
        $path = "/api/v1/teams/{$team}";
        $this->withoutMiddleware(RequireXsrfToken::class);

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id)->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonFragment(['id' => $team, 'name' => 'Engineering', 'read_only' => true])
            ->assertJsonPath('data.active_team_id', null);
        $selected = $this->putJson('/api/v1/auth/team', ['team_id' => $team])->assertOk()
            ->assertJsonPath('data.active_team_read_only', true)
            ->assertJsonPath('data.navigation.users', true)
            ->assertJsonPath('data.navigation.activity', false)
            ->assertJsonPath('data.navigation.audit_trail', false)
            ->assertJsonPath('data.navigation.roles', false)
            ->assertJsonPath('data.navigation.access_requests', false);
        $this->useTeamSelection($selected);
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', $team);
        $this->getJson($path.'/users')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $resident->id)
            ->assertJsonPath('meta.can_manage_access', false)
            ->assertJsonMissingPath('data.0.is_owner')->assertJsonMissingPath('data.0.is_team_admin')
            ->assertJsonMissing(['id' => $outsider->id]);

        $this->assertDatabaseHas('audit_log', ['event' => 'team_directory_observed', 'team_id' => $team, 'causer_id' => $admin->id]);
        foreach (['/users/export', '/users/admission', '/roles', '/activity', '/audit-trail', '/notifications'] as $suffix) {
            $this->getJson($path.$suffix)->assertNotFound();
        }
        $this->postJson($path.'/users/admissions', [])->assertNotFound();
        // Direct App Roles is independent of the selected team; observing the team
        // does not grant access to its private role catalog.
        $appRoles = $this->getJson('/api/v1/access/roles');
        if ($role === PlatformRoles::SUPER_ADMIN) {
            $appRoles->assertOk()->assertJsonCount(2, 'data.roles')
                ->assertJsonFragment(['name' => PlatformRoles::SUPER_ADMIN, 'is_system' => true])
                ->assertJsonFragment(['name' => PlatformRoles::APP_ADMIN, 'is_system' => true]);
        } else {
            $appRoles->assertForbidden();
        }
        $this->deleteJson($path.'/users/'.$resident->id)->assertNotFound();
        $this->getJson('/api/v1/users/'.$resident->id.'/custom-roles')
            ->assertStatus($role === PlatformRoles::SUPER_ADMIN ? 404 : 403);
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $admin->id]);
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $admin->id]);

        $this->useTeamSelection($this->putJson('/api/v1/auth/team', ['team_id' => null])->assertOk()->assertJsonPath('data.active_team_id', null));
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', null);
        $this->useTeamSelection($this->putJson('/api/v1/auth/team', ['team_id' => $team])->assertOk());
        DB::table('teams')->where('id', $team)->update(['archived_at' => now()]);
        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_id', null);
        $this->getJson($path.'/users')->assertNotFound();
        $this->putJson('/api/v1/auth/team', ['team_id' => $team])->assertForbidden();

        $this->actingAs($outsider)->getJson($path.'/users')->assertNotFound();
    }

    public function test_instance_observer_privilege_cannot_override_a_restricted_membership(): void
    {
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $team = $this->insertTeamFixture(['slug' => 'limited', 'name' => 'Limited']);
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $admin->id]);
        $role = Role::create(['name' => 'portal-only', 'guard_name' => 'web', 'team_id' => $team]);
        $role->givePermissionTo(PermissionCatalog::ACCESS);
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'model_id' => $admin->id, 'model_type' => $admin->getMorphClass(), 'role_id' => $role->id,
        ]);

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id)->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonFragment(['id' => $team, 'name' => 'Limited'])
            ->assertJsonMissingPath('data.teams.1.read_only');
        $this->withoutMiddleware(RequireXsrfToken::class)->putJson('/api/v1/auth/team', ['team_id' => $team])->assertOk()
            ->assertJsonPath('data.navigation.users', false)
            ->assertJsonPath('data.navigation.diagnostics', true);
        $this->getJson("/api/v1/teams/{$team}/users")->assertForbidden();
        $this->assertDatabaseMissing('audit_log', ['event' => 'team_directory_observed', 'team_id' => $team]);
    }

    public static function platformRoles(): array
    {
        return ['Super Admin' => [PlatformRoles::SUPER_ADMIN], 'App Admin' => [PlatformRoles::APP_ADMIN]];
    }

    private function useTeamSelection(TestResponse $response): void
    {
        $session = config('session.cookie');
        $this->withCredentials()->withUnencryptedCookies([
            $session => $response->getCookie($session, false)->getValue(),
            TeamSelectionCookie::NAME => $response->getCookie(TeamSelectionCookie::NAME, false)->getValue(),
        ]);
    }
}
