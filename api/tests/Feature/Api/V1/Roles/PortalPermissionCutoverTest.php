<?php

namespace Tests\Feature\Api\V1\Roles;

use App\Actions\Portal\Users\ApplyUserImport;
use App\Models\User;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class PortalPermissionCutoverTest extends TestCase
{
    #[DataProvider('modes')]
    public function test_portal_requires_reconciled_roles_without_expanding_legacy_eligibility(bool $teams): void
    {
        config(['permission.teams' => $teams, 'permission.enforce_portal_access' => true]);
        $this->artisan('migrate')->assertSuccessful();
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => $teams]);

        $admin = User::factory()->create(['is_admin' => true]);
        $member = User::factory()->create();
        $disabled = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $pending = User::factory()->create(['is_admin' => true, 'requires_setup' => true]);
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertForbidden();

        $this->seed(PermissionCatalogSeeder::class);
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertOk();
        $this->getJson('/api/v1/access-catalog')->assertOk()->assertJsonPath('data.0.portal_access', true);
        foreach ([$member, $disabled, $pending] as $ineligible) {
            $this->actingAs($ineligible)->getJson('/api/v1/auth/session')->assertForbidden();
        }

        $rows = [['line' => 2, 'data' => ['name' => 'Imported QA Member', 'email' => 'imported@example.test'], 'errors' => []]];
        $this->assertSame(1, app(ApplyUserImport::class)->handle($admin->id, $rows)['counts']['created']);
        $imported = User::query()->where('email', 'imported@example.test')->sole();
        $memberRole = DB::table('roles')->where('name', 'member')->value('id');
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $imported->id, 'role_id' => $memberRole]);
        $this->assertTrue($imported->is_disabled);
        $this->assertTrue($imported->requires_setup);
        $this->assertFalse($imported->is_admin);

        if ($teams) {
            DB::table('portal_team_memberships')->where('user_id', $admin->id)->delete();
            $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertForbidden();
            $this->seed(PermissionCatalogSeeder::class);
        }

        DB::table('model_has_roles')->where('model_id', $admin->id)->delete();
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertForbidden();
        $this->seed(PermissionCatalogSeeder::class);

        config(['permission.teams' => ! $teams]);
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertForbidden();
    }

    #[DataProvider('modes')]
    public function test_existing_routes_require_the_exact_action_permission_only_during_cutover(bool $teams): void
    {
        config(['permission.teams' => $teams, 'permission.enforce_portal_access' => true]);
        $this->artisan('migrate')->assertSuccessful();
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => $teams]);
        $admin = User::factory()->create(['is_admin' => true]);
        $this->seed(PermissionCatalogSeeder::class);

        $this->actingAs($admin)->getJson('/api/v1/users')->assertOk();
        $this->get('/api/v1/users/export')->assertOk();
        $this->getJson('/api/v1/account/preferences')->assertOk();

        $remove = static function (string $name): void {
            $permission = DB::table('permissions')->where('name', $name)->value('id');
            DB::table('role_has_permissions')->where('permission_id', $permission)->delete();
        };

        $remove('users.export');
        $this->get('/api/v1/users/export')->assertForbidden();
        $this->getJson('/api/v1/users')->assertOk();
        $this->getJson('/api/v1/auth/session')->assertOk();

        $remove('account.manage-own');
        $this->getJson('/api/v1/account/preferences')->assertForbidden();
        $this->getJson('/api/v1/access-catalog')->assertOk();

        config(['permission.enforce_portal_access' => false]);
        $this->get('/api/v1/users/export')->assertOk();
        $this->getJson('/api/v1/account/preferences')->assertOk();
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'no teams' => [false]];
    }
}
