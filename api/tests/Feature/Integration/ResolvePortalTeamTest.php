<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\ResolvePortalTeam;
use App\Models\PortalTeam;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use RuntimeException;
use Spatie\Permission\PermissionRegistrar;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

class ResolvePortalTeamTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_each_route_keeps_its_own_team_scope_and_restores_spatie_context(): void
    {
        [$actor, $design, $support] = $this->twoTeams();
        $this->actingAs($actor);
        $actor->setRelation('roles', collect([1]));
        $permissions = app(PermissionRegistrar::class);
        $permissions->setPermissionsTeamId($support);

        $this->getJson("/api/fixture/teams/{$design}?team={$support}")
            ->assertOk()->assertExactJson(['team' => $design, 'spatie_team' => $design, 'cached_roles' => false]);
        $this->assertSame($support, $permissions->getPermissionsTeamId());
        $this->assertFalse($actor->relationLoaded('roles'));

        try {
            $this->withoutExceptionHandling()->getJson("/api/fixture/teams/{$design}?fail=1");
            $this->fail('Expected the fixture route to throw.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Fixture action failed.', $exception->getMessage());
        }
        $this->assertSame($support, $permissions->getPermissionsTeamId());

        $this->getJson("/api/fixture/teams/{$support}")
            ->assertOk()->assertJsonPath('team', $support);
    }

    public function test_membership_revocation_and_archival_take_effect_without_a_new_session(): void
    {
        [$actor, $design, $support] = $this->twoTeams();
        $this->getJson("/api/fixture/teams/{$design}")->assertUnauthorized();
        $this->actingAs($actor);
        $this->getJson("/api/fixture/teams/{$design}")->assertOk();

        DB::table('portal_team_memberships')->where('portal_team_id', $design)->where('user_id', $actor->id)->delete();
        $this->getJson("/api/fixture/teams/{$design}")->assertNotFound();
        $this->getJson("/api/fixture/teams/{$support}")->assertOk();
        DB::table('portal_teams')->where('id', $support)->update(['archived_at' => now('UTC')]);
        $this->getJson("/api/fixture/teams/{$support}")->assertNotFound();
        $this->assertNull(app(PermissionRegistrar::class)->getPermissionsTeamId());
    }

    public function test_team_routes_are_unavailable_when_teams_is_off_or_install_scope_is_unready(): void
    {
        [$actor, $design] = $this->twoTeams();
        $this->actingAs($actor);

        config(['permission.teams' => false]);
        $this->getJson("/api/fixture/teams/{$design}")->assertNotFound();
        config(['permission.teams' => true]);
        DB::table('first_admin_claims')->where('id', 1)->update(['permission_catalog_ready_at' => null]);
        $this->getJson("/api/fixture/teams/{$design}")->assertServiceUnavailable();
    }

    /** @return array{User, int, int} */
    private function twoTeams(): array
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $actor = User::factory()->create();
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => true, 'permission_catalog_ready_at' => now('UTC')]);
        $design = DB::table('portal_teams')->insertGetId(['slug' => 'design', 'name' => 'Design']);
        $support = DB::table('portal_teams')->insertGetId(['slug' => 'support', 'name' => 'Support']);
        DB::table('portal_team_memberships')->insert([
            ['portal_team_id' => $design, 'user_id' => $actor->id],
            ['portal_team_id' => $support, 'user_id' => $actor->id],
        ]);

        Route::get('/api/fixture/teams/{team}', function (Request $request): JsonResponse {
            if ($request->boolean('fail')) {
                throw new RuntimeException('Fixture action failed.');
            }

            return response()->json([
                'team' => $request->attributes->get(PortalTeam::class)->id,
                'spatie_team' => app(PermissionRegistrar::class)->getPermissionsTeamId(),
                'cached_roles' => $request->user()->relationLoaded('roles'),
            ]);
        })->middleware(ResolvePortalTeam::class);

        return [$actor, $design, $support];
    }
}
