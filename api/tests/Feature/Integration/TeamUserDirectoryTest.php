<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Users\ListTeamUsers;
use App\Http\Middleware\ResolvePortalTeam;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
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
        $design = DB::table('portal_teams')->insertGetId(['slug' => 'design', 'name' => 'Design']);
        $support = DB::table('portal_teams')->insertGetId(['slug' => 'support', 'name' => 'Support']);
        $other = DB::table('portal_teams')->insertGetId(['slug' => 'other', 'name' => 'Other']);
        $actor = User::factory()->create(['name' => 'Zebra Actor', 'is_admin' => false]);
        $designer = User::factory()->create(['name' => 'Alex Shared', 'email' => 'designer@example.test', 'requires_setup' => true]);
        $supporter = User::factory()->create(['name' => 'Alex Shared', 'email' => 'supporter@example.test']);
        DB::table('portal_team_memberships')->insert([
            ['portal_team_id' => $design, 'user_id' => $actor->id],
            ['portal_team_id' => $design, 'user_id' => $designer->id],
            ['portal_team_id' => $support, 'user_id' => $actor->id],
            ['portal_team_id' => $support, 'user_id' => $supporter->id],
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

        Route::get('/api/fixture/teams/{team}/users', ListTeamUsers::class)->middleware(ResolvePortalTeam::class);
        $this->actingAs($actor);
        $url = "/api/fixture/teams/{$design}/users";
        $this->getJson($url.'?per_page=1')->assertOk()
            ->assertExactJson([
                'data' => [['id' => $designer->id, 'name' => 'Alex Shared', 'email' => 'designer@example.test']],
                'meta' => ['current_page' => 1, 'last_page' => 2, 'per_page' => 1, 'total' => 2],
            ]);
        $this->getJson($url.'?per_page=1&page=2')->assertOk()->assertJsonPath('data.0.id', $actor->id);
        $this->getJson($url.'?q=alEX')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $designer->id);
        $this->getJson($url.'?q=supporter')->assertOk()->assertJsonPath('meta.total', 0)->assertJsonCount(0, 'data');
        $this->getJson($url.'?status=disabled')->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$support}/users")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$other}/users")->assertNotFound();
    }
}
