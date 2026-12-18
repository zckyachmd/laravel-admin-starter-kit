<?php

namespace Tests\Feature\Integration;

use App\Http\Controllers\Api\V1\Users\ListTeamUsers;
use App\Http\Middleware\ResolveTeamContext;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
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
        $design = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']);
        $support = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
        $other = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'other', 'name' => 'Other']);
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
        $url = "/api/fixture/teams/{$this->teamPublicId($design)}/users";
        $this->getJson($url.'?per_page=1')->assertOk()
            ->assertExactJson([
                'data' => [['id' => $designer->public_id, 'name' => 'Alex Shared', 'email' => 'designer@example.test']],
                'meta' => ['current_page' => 1, 'last_page' => 2, 'per_page' => 1, 'total' => 2, 'can_manage_access' => false],
            ]);
        $this->getJson($url.'?per_page=1&page=2')->assertOk()->assertJsonPath('data.0.id', $actor->public_id);
        $this->getJson($url.'?q=alEX')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $designer->public_id);
        $this->getJson($url.'?per_page=51')->assertUnprocessable()->assertJsonValidationErrors('per_page');
        $this->getJson($url.'?q=supporter')->assertOk()->assertJsonPath('meta.total', 0)->assertJsonCount(0, 'data');
        foreach (['active', 'disabled'] as $status) {
            $this->getJson($url.'?status='.$status)->assertUnprocessable()
                ->assertJsonValidationErrors(['status' => __('validation.prohibited', ['attribute' => 'status'])]);
        }
        foreach (['pending', ''] as $status) {
            $this->getJson($url.'?status='.$status)->assertUnprocessable()
                ->assertJsonValidationErrors('status');
        }
        $this->getJson($url.'?status%5B%5D=active')->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$this->teamPublicId($support)}/users?status=active")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$this->teamPublicId($support)}/users?status=invalid")->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson("/api/fixture/teams/{$this->teamPublicId($support)}/users")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$this->teamPublicId($other)}/users")->assertNotFound();
    }
}
