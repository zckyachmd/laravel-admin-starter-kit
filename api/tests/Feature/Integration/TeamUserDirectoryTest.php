<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Teams\TeamPresenceController;
use App\Http\Controllers\Api\V1\Users\ListTeamUsers;
use App\Http\Middleware\ResolveTeamContext;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use App\Platform\Realtime\DirectoryPresence;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

class TeamUserDirectoryTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_directory_paginates_and_searches_within_only_the_requested_team(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        InstallationState::create(true);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $design = $this->insertTeamFixture(['slug' => 'design', 'name' => 'Design']);
        $support = $this->insertTeamFixture(['slug' => 'support', 'name' => 'Support']);
        $other = $this->insertTeamFixture(['slug' => 'other', 'name' => 'Other']);
        $actor = User::factory()->create(['name' => 'Zebra Actor', 'is_admin' => false]);
        $designer = User::factory()->create(['name' => 'Alex Shared', 'email' => 'designer@example.test', 'requires_setup' => true]);
        $supporter = User::factory()->create(['name' => 'Alex Shared', 'email' => 'supporter@example.test']);
        DB::table('team_memberships')->insert([
            ['team_id' => $design, 'user_id' => $actor->id],
            ['team_id' => $design, 'user_id' => $designer->id],
            ['team_id' => $support, 'user_id' => $actor->id],
            ['team_id' => $support, 'user_id' => $supporter->id],
        ]);

        $enter = Permission::findOrCreate(PermissionCatalog::ACCESS, 'web');
        $read = Permission::findOrCreate(PermissionCatalog::READ_USERS, 'web');
        foreach ([$design, $support] as $teamId) {
            $role = Role::create(['team_id' => $teamId, 'name' => 'editor', 'guard_name' => 'web']);
            $role->givePermissionTo($enter);
            if ($teamId === $design) {
                $role->givePermissionTo($read);
            }
            DB::table('model_has_roles')->insert([
                'team_id' => $teamId, 'role_id' => $role->id, 'model_id' => $actor->id, 'model_type' => $actor->getMorphClass(),
            ]);
        }

        Route::get('/api/fixture/teams/{team}/users', ListTeamUsers::class)->middleware(ResolveTeamContext::class);
        $this->actingAs($actor);
        $url = "/api/fixture/teams/{$design}/users";
        $this->getJson($url.'?per_page=1')->assertOk()
            ->assertExactJson([
                'data' => [['id' => $designer->id, 'name' => 'Alex Shared', 'email' => 'designer@example.test', 'account_status' => 'setup', 'is_owner' => false, 'is_team_admin' => false]],
                'meta' => ['current_page' => 1, 'last_page' => 2, 'per_page' => 1, 'total' => 2, 'can_filter_member_details' => true, 'can_manage_access' => false],
            ]);
        $this->getJson($url.'?per_page=1&page=2')->assertOk()->assertJsonPath('data.0.id', $actor->id);
        $this->getJson($url.'?q=alEX')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $designer->id);
        $this->getJson($url.'?per_page=51')->assertUnprocessable()->assertJsonValidationErrors('per_page');
        $this->getJson($url.'?q=supporter')->assertOk()->assertJsonPath('meta.total', 0)->assertJsonCount(0, 'data');
        $this->getJson($url.'?status=setup')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $designer->id)->assertJsonPath('data.0.account_status', 'setup');
        $this->getJson($url.'?status=disabled')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url.'?role=owner')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url.'?sort=status_desc')->assertOk()->assertJsonPath('data.0.id', $designer->id);
        $this->getJson($url.'?sort=role_desc')->assertOk()->assertJsonPath('data.0.id', $designer->id);
        foreach (['pending', ''] as $status) {
            $this->getJson($url.'?status='.$status)->assertUnprocessable()
                ->assertJsonValidationErrors('status');
        }
        $this->getJson($url.'?status%5B%5D=active')->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$support}/users?status=active")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$support}/users?status=invalid")->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$support}/users")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$other}/users")->assertNotFound();
    }

    public function test_presence_snapshot_omits_nonmembers_and_subscription_checks_exact_team(): void
    {
        config([
            'permission.teams' => true, 'app.url' => 'https://localhost',
            'realtime.enabled' => true, 'realtime.directory_presence' => true,
            'session.secure' => true, 'queue.default' => 'database', 'cache.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => 'test_public_app_key',
            'broadcasting.connections.reverb.secret' => str_repeat('a', 32),
        ]);
        $this->migratePermissionSchema();
        InstallationState::create(true);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $team = $this->insertTeamFixture(['slug' => 'presence', 'name' => 'Presence']);
        $other = $this->insertTeamFixture(['slug' => 'other', 'name' => 'Other']);
        $viewer = User::factory()->create();
        $inside = User::factory()->create();
        $outside = User::factory()->create();
        $role = Role::create(['team_id' => $team, 'name' => 'viewer', 'guard_name' => 'web']);
        $role->givePermissionTo([
            Permission::findOrCreate(PermissionCatalog::ACCESS, 'web'),
            Permission::findOrCreate(PermissionCatalog::READ_USERS, 'web'),
        ]);
        DB::table('team_memberships')->insert([
            ['team_id' => $team, 'user_id' => $viewer->id],
            ['team_id' => $team, 'user_id' => $inside->id],
            ['team_id' => $other, 'user_id' => $outside->id],
        ]);
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'role_id' => $role->id, 'model_id' => $viewer->id, 'model_type' => $viewer->getMorphClass(),
        ]);
        $scopedRole = Role::create(['team_id' => $team, 'name' => 'admin', 'guard_name' => 'web']);
        $otherRole = Role::create(['team_id' => $other, 'name' => 'admin', 'guard_name' => 'web']);
        DB::table('model_has_roles')->insert([
            ['team_id' => $team, 'role_id' => $scopedRole->id, 'model_id' => $inside->id, 'model_type' => $inside->getMorphClass()],
            ['team_id' => $other, 'role_id' => $otherRole->id, 'model_id' => $viewer->id, 'model_type' => $viewer->getMorphClass()],
        ]);
        DB::table('teams')->where('id', $team)->update(['owner_user_id' => $inside->id]);
        app(DirectoryPresence::class)->renew($inside->id, 'fixture-session', 'fixture-tab', true);
        app(DirectoryPresence::class)->recordLastSeen($inside->id, now()->timestamp);
        Route::get('/api/fixture/teams/{team}/users', ListTeamUsers::class)->middleware(ResolveTeamContext::class);
        Route::get('/api/fixture/teams/{team}/users/presence', [TeamPresenceController::class, 'snapshot'])->middleware(ResolveTeamContext::class);
        Route::post('/api/fixture/teams/{team}/users/presence/broadcast-auth', [TeamPresenceController::class, 'authorizeChannel'])->middleware(ResolveTeamContext::class);

        $this->actingAs($viewer);
        $url = 'https://localhost/api/fixture/teams/'.$team.'/users';
        $this->getJson($url)->assertOk()
            ->assertJsonPath('meta.realtime_presence_channel', 'private-'.DirectoryPresence::teamChannel($team))
            ->assertJsonPath('data.0.is_disabled', null);
        $this->getJson($url)->assertOk()->assertJsonFragment(['id' => $inside->id, 'is_owner' => true, 'is_team_admin' => true])
            ->assertJsonFragment(['id' => $viewer->id, 'is_owner' => false, 'is_team_admin' => false]);
        $this->getJson($url.'/presence?'.http_build_query(['ids' => [$outside->id, $inside->id, $viewer->id]]))
            ->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.id', $inside->id)
            ->assertJsonPath('data.0.presence.state', 'online')->assertJsonPath('data.1.presence', null);
        $this->getJson('https://localhost/api/fixture/teams/'.$other.'/users/presence?'.http_build_query(['ids' => [$outside->id]]))
            ->assertNotFound();
        $this->postJson($url.'/presence/broadcast-auth', [
            'socket_id' => '1.1', 'channel_name' => 'private-'.DirectoryPresence::teamChannel($other),
        ])->assertForbidden();
        $this->postJson($url.'/presence/broadcast-auth', [
            'socket_id' => '1.1', 'channel_name' => 'private-'.DirectoryPresence::teamChannel($team),
        ])->assertOk()->assertJsonStructure(['auth']);
    }
}
