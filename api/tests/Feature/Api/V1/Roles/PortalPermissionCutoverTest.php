<?php

namespace Tests\Feature\Api\V1\Roles;

use App\Models\User;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\RequestsDirectoryExports;
use Tests\TestCase;

final class PortalPermissionCutoverTest extends TestCase
{
    use RequestsDirectoryExports;

    protected function tearDown(): void
    {
        // This suite builds different Teams schemas; the next RefreshDatabase test must migrate again.
        RefreshDatabaseState::$migrated = false;
        parent::tearDown();
    }

    #[DataProvider('modes')]
    public function test_portal_requires_reconciled_roles_without_expanding_legacy_eligibility(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate:fresh')->assertSuccessful();
        InstallationState::create($teams);

        $admin = User::factory()->create(['is_admin' => true]);
        $member = User::factory()->create();
        $disabled = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $pending = User::factory()->create(['is_admin' => true, 'requires_setup' => true]);
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertForbidden();

        $this->seed(PermissionCatalogSeeder::class);
        $session = $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertOk();
        if ($teams) {
            $session->assertJsonPath('data.active_team_name', 'Default team');
            DB::table('teams')->where('slug', 'default')->update(['name' => 'Operations']);
            $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.active_team_name', 'Operations');
        } else {
            $session->assertJsonMissingPath('data.active_team_name');
        }
        $this->getJson('/api/v1/access-catalog')->assertOk()->assertJsonPath('data.0.portal_access', true);
        foreach ([$member, $disabled, $pending] as $ineligible) {
            $this->actingAs($ineligible)->getJson('/api/v1/auth/session')->assertForbidden();
        }

        $this->assertDatabaseMissing('roles', ['name' => 'member']);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $member->id]);

        if ($teams) {
            DB::table('team_memberships')->where('user_id', $admin->id)->delete();
            $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertOk();
            $this->seed(PermissionCatalogSeeder::class);
            $this->assertDatabaseMissing('team_memberships', ['user_id' => $admin->id]);
            $this->getJson('/api/v1/auth/session')->assertOk();
            DB::table('team_memberships')->insert(['team_id' => DB::table('teams')->value('id'), 'user_id' => $admin->id]);
        }

        DB::table('model_has_roles')->where('model_id', $admin->id)->delete();
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertOk();
        DB::table('platform_role_assignments')->where('user_id', $admin->id)->delete();
        $this->getJson('/api/v1/auth/session')->assertForbidden();
        $this->seed(PermissionCatalogSeeder::class);
        $this->getJson('/api/v1/auth/session')->assertForbidden();

        config(['permission.teams' => ! $teams]);
        $this->actingAs($admin)->getJson('/api/v1/auth/session')->assertForbidden();
    }

    #[DataProvider('modes')]
    public function test_existing_routes_require_the_exact_action_permission(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate:fresh')->assertSuccessful();
        InstallationState::create($teams);
        $admin = User::factory()->create(['is_admin' => true]);
        $this->seed(PermissionCatalogSeeder::class);

        $this->actingAs($admin)->getJson('/api/v1/users')->assertOk();
        $this->requestDirectoryExport($admin)->assertAccepted();
        $this->getJson('/api/v1/account/preferences', ['X-Expected-Account' => $admin->id])->assertOk();

        $remove = static function (string $name): void {
            $permission = DB::table('permissions')->where('name', $name)->value('id');
            DB::table('role_has_permissions')->where('permission_id', $permission)->delete();
        };

        $remove('users.export');
        $this->requestDirectoryExport($admin)->assertForbidden();
        $this->getJson('/api/v1/users')->assertOk();
        $this->getJson('/api/v1/auth/session')->assertOk();

        $remove('account.manage-own');
        $this->getJson('/api/v1/account/preferences')->assertForbidden();
        $this->getJson('/api/v1/access-catalog')->assertOk();

        $this->seed(PermissionCatalogSeeder::class);
        $this->requestDirectoryExport($admin)->assertForbidden();
        $this->getJson('/api/v1/account/preferences')->assertForbidden();
    }

    #[DataProvider('modes')]
    public function test_installer_finishes_catalog_setup_for_a_claim_with_recorded_mode(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate:fresh')->assertSuccessful();
        InstallationState::create($teams);
        $password = 'fictional-portal-install-proof';
        $admin = User::factory()->create(['is_admin' => true, 'password' => $password]);
        $payload = ['email' => $admin->email, 'password' => $password];

        $this->postJson('/api/v1/auth/login', $payload)->assertOk();
        $this->getJson('/api/v1/auth/session')->assertForbidden()->assertExactJson(['account_id' => $admin->id]);
        $this->postJson('/api/v1/auth/logout')->assertConflict();
        $this->postJson('/api/v1/auth/logout', [], ['X-Expected-Account' => (string) \Illuminate\Support\Str::uuid7()])->assertConflict();
        $this->getJson('/api/v1/auth/session')->assertForbidden()->assertJsonPath('account_id', $admin->id);
        $this->postJson('/api/v1/auth/logout', [], ['X-Expected-Account' => $admin->id])->assertNoContent();
        $this->getJson('/api/v1/auth/session')->assertUnauthorized();
        $this->artisan('app:install', ['--no-interaction' => true])->assertSuccessful();
        $this->assertSame($teams, InstallationState::read()?->permission_teams);
        $this->postJson('/api/v1/auth/login', $payload)->assertOk();
        $this->getJson('/api/v1/auth/session')->assertOk();
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'no teams' => [false]];
    }
}
