<?php

namespace Tests\Feature\Integration;

use App\Http\Middleware\ResolveTeamContext;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamAccessManagementTest extends TestCase
{
    use FreshPermissionSchema;

    private const PASSWORD = 'team-management-fixture-password';

    public function test_role_definitions_and_assignments_are_scoped_and_require_proof(): void
    {
        [$admin, $member, $design, $support] = $this->fixtures();

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id)->withServerVariables(['PORTAL_REQUEST_ID' => str_repeat('a', 32)]);
        $designUrl = "/api/fixture/teams/{$this->teamPublicId($design)}";
        $supportUrl = "/api/fixture/teams/{$this->teamPublicId($support)}";
        $this->getJson($designUrl.'/users')->assertOk()->assertJsonPath('meta.can_manage_access', true);
        $this->postJson($designUrl.'/roles', $this->rolePayload('editor', [PermissionCatalog::ACCESS]) + ['team_id' => $support])
            ->assertUnprocessable();
        $designRole = $this->postJson($designUrl.'/roles', $this->rolePayload('editor', [PermissionCatalog::ACCESS, PermissionCatalog::READ_USERS]))
            ->assertCreated()->json('data.id');
        $supportRole = $this->postJson($supportUrl.'/roles', $this->rolePayload('editor', [PermissionCatalog::ACCESS]))
            ->assertCreated()->json('data.id');
        $this->assertNotSame($designRole, $supportRole);
        $this->assertDatabaseHas('audit_log', ['event' => 'team_role_created', 'team_id' => $design,
            'properties->request_id' => str_repeat('a', 32)]);
        $this->getJson($designUrl.'/roles?per_page=1')->assertOk()->assertJsonCount(1, 'data.roles')->assertJsonPath('meta.total', 2);
        $this->patchJson($supportUrl."/roles/{$designRole}", $this->rolePayload('renamed', []), ['If-Match' => '"0"'])->assertNotFound();
        $this->patchJson($supportUrl."/roles/{$supportRole}", $this->rolePayload('editor', [PermissionCatalog::READ_DIAGNOSTICS]), ['If-Match' => '"0"'])
            ->assertUnprocessable()->assertJsonValidationErrors('permissions');
        $this->postJson($designUrl.'/roles', $this->rolePayload('editor', []))->assertUnprocessable()->assertJsonValidationErrors('name');

        $destination = $designUrl."/users/{$member->public_id}/role-assignment";
        $this->putJson($destination, ['role_id' => $designRole, 'assigned' => true, 'password' => self::PASSWORD],
            ['X-Expected-Account' => $member->public_id])->assertConflict();
        $this->putJson($destination, ['role_id' => $supportRole, 'assigned' => true, 'password' => self::PASSWORD])->assertNotFound();
        $this->putJson($destination, ['role_id' => $designRole, 'assigned' => true, 'password' => 'incorrect'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->putJson($destination, ['role_id' => $designRole, 'assigned' => true, 'password' => self::PASSWORD])
            ->assertOk()->assertJsonPath('data.assigned', true);
        $this->getJson($destination)->assertOk()->assertJsonPath('data.roles.0.assigned', true);
        $resolver = app(TeamPermissions::class);
        $this->assertTrue($resolver->allows($member, $design, PermissionCatalog::READ_USERS));
        $this->assertFalse($resolver->allows($member, $support));
        $this->travel(61)->seconds();

        $this->patchJson($designUrl."/roles/{$designRole}", $this->rolePayload('edited', []), ['If-Match' => '"0"'])->assertConflict();
        $this->putJson($destination, ['role_id' => $designRole, 'assigned' => false, 'password' => self::PASSWORD])
            ->assertOk()->assertJsonPath('data.assigned', false);
        $this->assertFalse($resolver->allows($member, $design));
        $this->patchJson($designUrl."/roles/{$designRole}", $this->rolePayload('edited', []), ['If-Match' => '"0"'])->assertOk();
        $this->assertDatabaseHas('audit_log', ['event' => 'team_role_updated', 'team_id' => $design,
            'properties->request_id' => str_repeat('a', 32)]);
        $this->assertDatabaseHas('audit_log', ['event' => 'team_role_assignment_changed', 'subject_id' => $member->id, 'team_id' => $design,
            'properties->request_id' => str_repeat('a', 32)]);
    }

    public function test_team_admin_cannot_grant_system_role_or_remove_last_admin_and_member_removal_is_local(): void
    {
        [$admin, $member, $design, $support] = $this->fixtures();

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id)->withServerVariables(['PORTAL_REQUEST_ID' => str_repeat('a', 32)]);
        $url = "/api/fixture/teams/{$this->teamPublicId($design)}";
        $role = Role::query()->where('team_id', $design)->where('name', 'admin')->sole();

        $this->patchJson($url."/roles/{$role->id}", $this->rolePayload('admin', []), ['If-Match' => '"0"'])->assertConflict();
        $this->putJson($url."/users/{$member->public_id}/role-assignment", ['role_id' => $role->id, 'assigned' => true, 'password' => self::PASSWORD])
            ->assertConflict();
        $this->deleteJson($url."/users/{$admin->public_id}", ['password' => self::PASSWORD])->assertConflict();
        $this->deleteJson($url."/users/{$member->public_id}", ['password' => self::PASSWORD])->assertNoContent();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $design, 'user_id' => $member->id]);
        $this->assertDatabaseHas('team_memberships', ['team_id' => $support, 'user_id' => $member->id]);
        $this->assertDatabaseHas('users', ['id' => $member->id, 'is_disabled' => false]);
        $this->assertDatabaseHas('audit_log', ['event' => 'team_member_removed', 'subject_id' => $member->id, 'team_id' => $design,
            'properties->request_id' => str_repeat('a', 32)]);
        $this->getJson($url."/users/{$member->public_id}/role-assignment")->assertNotFound();
    }

    public function test_team_catalog_grant_does_not_make_a_member_a_role_manager(): void
    {
        [$admin, $member, $design] = $this->fixtures();
        $url = "/api/fixture/teams/{$this->teamPublicId($design)}";
        $permission = $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id)->postJson($url.'/roles',
            $this->rolePayload('reader', [PermissionCatalog::ACCESS, PermissionCatalog::READ_ACCESS_CATALOG]))
            ->assertCreated()->json('data.id');
        $this->putJson($url."/users/{$member->public_id}/role-assignment",
            ['role_id' => $permission, 'assigned' => true, 'password' => self::PASSWORD])->assertOk();

        $this->actingAs($member)->withHeader('X-Expected-Account', $member->public_id)->getJson($url.'/roles')->assertForbidden();
        $this->postJson($url.'/roles', $this->rolePayload('unexpected', []))->assertForbidden();
        $this->assertDatabaseMissing('roles', ['team_id' => $design, 'name' => 'unexpected']);
    }

    public function test_incomplete_team_admin_cannot_manage_roles_in_that_team(): void
    {
        [$admin, , $design, $support] = $this->fixtures();
        Role::query()->where('team_id', $design)->where('name', 'admin')->sole()
            ->revokePermissionTo(PermissionCatalog::READ_DIAGNOSTICS);

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id)->getJson("/api/fixture/teams/{$this->teamPublicId($design)}/roles")->assertForbidden();
        $this->getJson("/api/fixture/teams/{$this->teamPublicId($support)}/roles")->assertOk();
    }

    public function test_team_role_editor_rejects_old_revision_and_wrong_account(): void
    {
        [$admin, $member, $design] = $this->fixtures();
        $url = "/api/fixture/teams/{$this->teamPublicId($design)}/roles";
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id);
        $id = $this->postJson($url, $this->rolePayload('editor', []))->assertCreated()
            ->assertJsonPath('data.definition_revision', 0)->json('data.id');
        $url .= '/'.$id;
        $this->patchJson($url, $this->rolePayload('wrong-actor', []), [
            'If-Match' => '"0"', 'X-Expected-Account' => $member->public_id,
        ])->assertConflict();
        $this->patchJson($url, $this->rolePayload('new-editor', []), ['If-Match' => '"0"'])
            ->assertOk()->assertJsonPath('data.definition_revision', 1);
        $this->patchJson($url, $this->rolePayload('stale-editor', []), ['If-Match' => '"0"'])->assertStatus(412);
        $this->patchJson($url, $this->rolePayload('new-editor', []), ['If-Match' => '"1"'])
            ->assertOk()->assertJsonPath('data.definition_revision', 1);
        $this->assertDatabaseHas('roles', ['id' => $id, 'name' => 'new-editor', 'definition_revision' => 1]);
        $this->assertSame(1, DB::table('audit_log')->where('event', 'team_role_updated')->count());
    }

    /** @return array{User,User,int,int} */
    private function fixtures(): array
    {
        config([
            'permission.teams' => true,
            'auth.access.role_definitions_allowed' => true,
            'auth.access.role_assignments_allowed' => true,
        ]);
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $member = User::factory()->create();
        $design = (int) DB::table('teams')->where('slug', 'default')->value('id');
        $support = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
        $supportAdmin = Role::query()->create(['team_id' => $support, 'name' => 'admin', 'guard_name' => 'web']);
        $supportAdmin->givePermissionTo(PermissionCatalog::configured()['roles']['admin']);
        DB::table('team_memberships')->insert([
            ['team_id' => $support, 'user_id' => $admin->id],
            ['team_id' => $design, 'user_id' => $member->id],
            ['team_id' => $support, 'user_id' => $member->id],
        ]);
        DB::table('model_has_roles')->insert([
            'team_id' => $support, 'role_id' => $supportAdmin->id, 'model_type' => $admin->getMorphClass(), 'model_id' => $admin->id,
        ]);
        Route::prefix('api/fixture/teams/{team}')->middleware(ResolveTeamContext::class)
            ->group(base_path('routes/api/v1/team-access.php'));

        return [$admin, $member, $design, $support];
    }

    /** @param list<string> $grants
     * @return array{name:string,permissions:list<string>,password:string}
     */
    private function rolePayload(string $name, array $grants): array
    {
        return ['name' => $name, 'permissions' => $grants, 'password' => self::PASSWORD];
    }
}
