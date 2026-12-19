<?php

namespace Tests\Feature\Api\V1\Roles;

use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Fortify;
use PHPUnit\Framework\Attributes\DataProvider;
use PragmaRX\Google2FA\Google2FA;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class RoleDefinitionsTest extends TestCase
{
    use FreshPermissionSchema;

    private const PATH = '/api/v1/access/roles';

    private const PASSWORD = 'Fictional role definition test password';

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $app['config']->set('auth.access.role_definitions_allowed', true);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    #[DataProvider('modes')]
    public function test_full_admin_can_create_and_edit_only_an_unassigned_scoped_custom_role(bool $teams): void
    {
        $admin = $this->install($teams);
        $initial = $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id)->getJson(self::PATH)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.requires_totp', false)
            ->assertJsonPath('data.roles.0.name', 'admin')
            ->assertJsonPath('data.roles.0.is_system', true)
            ->assertJsonPath('data.roles.0.assigned_users_count', 1)
            ->assertJsonCount(1, 'data.roles');
        $this->assertNotContains('portal.access', $initial->json('data.permissions'));
        $this->assertNotContains('diagnostics.read', $initial->json('data.permissions'));

        $created = $this->postJson(self::PATH, $this->form('reviewer', ['users.read']))->assertCreated()
            ->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('data.permissions', ['users.read'])
            ->assertJsonMissingPath('data.assigned_users_count');
        $id = $created->json('data.id');
        $this->patchJson(self::PATH.'/'.$id, $this->form('review-team', ['users.read', 'access.read']), ['If-Match' => '"0"'])->assertOk()
            ->assertJsonPath('data.name', 'review-team')->assertJsonPath('data.permissions', ['access.read', 'users.read'])
            ->assertJsonPath('data.is_system', false)->assertJsonPath('data.definition_revision', 1);
        $this->patchJson(self::PATH.'/'.$id, $this->form('review-team', ['access.read', 'users.read']), ['If-Match' => '"1"'])->assertOk()->assertJsonPath('data.definition_revision', 1);

        $scope = $teams ? ['team_id' => DB::table('teams')->where('slug', 'default')->value('id')] : [];
        $this->assertDatabaseHas('roles', $scope + ['id' => $id, 'guard_name' => 'web', 'name' => 'review-team']);
        $this->assertSame(2, DB::table('audit_log')->where('event', 'like', 'portal_role_definition_%')->count());
        $audit = AuditLog::query()->where('event', 'portal_role_definition_updated')->sole();
        $this->assertSame($admin->id, $audit->causer_id);
        $this->assertNull($audit->subject_id);
        $this->assertSame($id, $audit->properties->get('role_id'));
        $this->assertTrue($audit->properties->get('name_changed'));
        $this->assertTrue($audit->properties->get('permissions_changed'));
        $this->assertSame(['old' => ['permission_count' => 1], 'attributes' => ['permission_count' => 2]], $audit->attribute_changes->all());

        $member = User::factory()->create(['is_disabled' => true]);
        if ($teams) {
            DB::table('team_memberships')->insert($scope + ['user_id' => $member->id]);
        }
        DB::table('model_has_roles')->insert([
            $scope + ['role_id' => $id, 'model_id' => $member->id, 'model_type' => $member->getMorphClass()],
            $scope + ['role_id' => $id, 'model_id' => $member->id, 'model_type' => 'fixture.non-user'],
        ]);
        $this->getJson(self::PATH)->assertOk()
            ->assertJsonPath('data.roles.1.name', 'review-team')
            ->assertJsonPath('data.roles.1.assigned_users_count', 1);
        $this->patchJson(self::PATH.'/'.$id, $this->form('assigned', []), ['If-Match' => '"1"'])->assertConflict();
        $this->deleteJson(self::PATH.'/'.$id)->assertMethodNotAllowed();
        $this->assertSame(2, DB::table('audit_log')->where('event', 'like', 'portal_role_definition_%')->count());
    }

    public function test_cross_team_api_guard_scope_and_system_roles_are_immutable(): void
    {
        $admin = $this->install(true);
        $other = $this->insertTeamFixture(['slug' => 'other', 'name' => 'Other synthetic team']);
        $foreign = DB::table('roles')->insertGetId(['team_id' => $other, 'name' => 'foreign', 'guard_name' => 'web']);
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $nonWeb = DB::table('roles')->insertGetId(['team_id' => $team, 'name' => 'non-web', 'guard_name' => 'api']);
        $adminRole = DB::table('roles')->where('team_id', $team)->where('name', 'admin')->value('id');

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id)->getJson(self::PATH)->assertOk()->assertDontSee('foreign')->assertDontSee('non-web');
        $this->patchJson(self::PATH.'/'.$foreign, $this->form('rename', []), ['If-Match' => '"0"'])->assertNotFound();
        $this->patchJson(self::PATH.'/'.$nonWeb, $this->form('rename', []), ['If-Match' => '"0"'])->assertNotFound();
        $this->patchJson(self::PATH.'/'.$adminRole, $this->form('rename', []), ['If-Match' => '"0"'])->assertConflict();
        $this->postJson(self::PATH, $this->form('member', []))->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->postJson(self::PATH, $this->form('full-admin', ['portal.access']))->assertUnprocessable()->assertJsonValidationErrors('permissions');
        $this->postJson(self::PATH, $this->form('not-catalog', ['roles.manage']))->assertUnprocessable()->assertJsonValidationErrors('permissions');
        $this->assertSame(0, DB::table('audit_log')->where('event', 'like', 'portal_role_definition_%')->count());
    }

    public function test_write_requires_current_password_and_confirmed_authenticator_when_the_actor_has_one(): void
    {
        $admin = $this->install(false);
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id);
        $this->postJson(self::PATH, $this->form('needs-proof', []) + ['totp_code' => null])->assertCreated();
        $this->postJson(self::PATH, array_replace($this->form('wrong-password', []), ['password' => 'incorrect']))
            ->assertUnprocessable()->assertJsonValidationErrors('password');

        config(['cache.default' => 'database']);
        $clock = new class extends Google2FA
        {
            public int $step = 60_000_000;

            public function getTimestamp(): int
            {
                return $this->step;
            }
        };
        $this->app->instance(Google2FA::class, $clock);
        app(EnableTwoFactorAuthentication::class)($admin);
        $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
        app(ConfirmTwoFactorAuthentication::class)($admin, $clock->getCurrentOtp($secret));
        $admin->refresh();

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id)->getJson(self::PATH)->assertOk()->assertJsonPath('data.requires_totp', true);
        $this->postJson(self::PATH, $this->form('missing-proof', []))->assertUnprocessable()->assertJsonValidationErrors('totp_code');

        $clock->step += 2;
        $this->postJson(self::PATH, $this->form('with-proof', ['users.read']) + ['totp_code' => $clock->getCurrentOtp($secret)])
            ->assertCreated();
        $this->assertSame(2, DB::table('audit_log')->where('event', 'like', 'portal_role_definition_%')->count());
    }

    public function test_gate_refuses_unreconciled_install_or_incomplete_full_role_and_remains_opt_in(): void
    {
        $admin = $this->install(false);
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id)->getJson(self::PATH)->assertOk();
        config(['auth.access.role_definitions_allowed' => false]);
        $this->getJson(self::PATH)->assertNotFound();
        config(['auth.access.role_definitions_allowed' => true]);

        $adminRole = DB::table('roles')->where('name', 'admin')->value('id');
        $activity = DB::table('permissions')->where('name', 'activity.read')->value('id');
        DB::table('role_has_permissions')->where('role_id', $adminRole)->where('permission_id', $activity)->delete();
        $this->getJson(self::PATH)->assertServiceUnavailable();

        $this->clearInstallationReadiness();
        $this->getJson(self::PATH)->assertForbidden();
    }

    public function test_role_mutation_uses_existing_browser_csrf_and_same_origin(): void
    {
        $admin = $this->install(false);
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->id);
        $xsrf = $this->getJson('/api/v1/auth/csrf')->assertNoContent()
            ->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $this->postJson(self::PATH, $this->form('protection-check', []))->assertStatus(419);
        $this->postJson(self::PATH, $this->form('protection-check', []), [
            'X-XSRF-TOKEN' => $xsrf, 'Origin' => 'https://different.example.test',
        ])->assertForbidden();
        $this->postJson(self::PATH, $this->form('protection-check', []), ['X-XSRF-TOKEN' => $xsrf])->assertCreated();
        $this->assertSame(1, DB::table('audit_log')->where('event', 'like', 'portal_role_definition_%')->count());
    }

    public function test_a_stale_role_editor_or_account_cannot_change_the_current_definition(): void
    {
        $admin = $this->install(false);
        $this->actingAs($admin);
        $path = self::PATH;
        $this->postJson($path, $this->form('unbound', []))->assertConflict();
        $this->withHeader('X-Expected-Account', $admin->id);
        $id = $this->postJson($path, $this->form('editor', []))->assertCreated()
            ->assertJsonPath('data.definition_revision', 0)->json('data.id');
        $path .= '/'.$id;
        $this->patchJson($path, $this->form('missing-revision', []))->assertStatus(428);
        $this->patchJson($path, $this->form('invalid-revision', []), ['If-Match' => '*'])
            ->assertUnprocessable()->assertJsonValidationErrors('definition_revision');
        $this->patchJson($path, $this->form('wrong-editor', []), [
            'X-Expected-Account' => (string) Str::uuid7(), 'If-Match' => '"0"',
        ])->assertConflict();
        $this->patchJson($path, $this->form('first-save', ['users.read']), ['If-Match' => '"0"'])
            ->assertOk()->assertJsonPath('data.definition_revision', 1);
        $this->travel(61)->seconds();
        $this->patchJson($path, $this->form('stale-save', []), ['If-Match' => '"0"'])->assertStatus(412);
        $this->assertDatabaseHas('roles', ['id' => $id, 'name' => 'first-save', 'definition_revision' => 1]);
        $this->assertSame(2, DB::table('audit_log')->where('event', 'like', 'portal_role_definition_%')->count());
    }

    private function install(bool $teams): User
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        InstallationState::create($teams);
        $admin = User::factory()->create(['is_admin' => true, 'password' => self::PASSWORD]);
        $this->seed(PermissionCatalogSeeder::class);

        return $admin->refresh();
    }

    /** @param list<string> $permissions */
    private function form(string $name, array $permissions): array
    {
        return ['name' => $name, 'permissions' => $permissions, 'password' => self::PASSWORD];
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'no teams' => [false]];
    }
}
