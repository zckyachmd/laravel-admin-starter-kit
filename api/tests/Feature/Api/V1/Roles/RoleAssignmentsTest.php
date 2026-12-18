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
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class RoleAssignmentsTest extends TestCase
{
    private const PASSWORD = 'Fictional role assignment test password';

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $app['config']->set('auth.access.role_assignments_allowed', true);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    #[DataProvider('modes')]
    public function test_single_supplemental_role_is_idempotent_and_never_opens_the_portal(bool $teams): void
    {
        [$admin, $member, $scope] = $this->install($teams);
        $reader = $this->role($scope, 'read-users', 'users.read');
        $activity = $this->role($scope, 'read-activity', 'activity.read');
        $unsafe = $this->role($scope, 'mutating-role', 'users.change-member-status');
        $url = '/api/v1/users/'.$member->public_id.'/custom-roles';
        $proof = ['password' => self::PASSWORD];
        $before = $member->getAttributes();

        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id)->getJson($url)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonCount(2, 'data.roles')->assertJsonPath('data.requires_totp', false);
        $this->getJson('/api/v1/users')->assertOk()->assertJsonPath('meta.custom_role_assignment_available', true);
        $this->putJson($url.'/'.$reader->getKey(), $proof, ['X-Expected-Account' => $member->public_id])->assertConflict();
        $this->getJson($url)->assertOk()->assertJsonMissing(['assigned' => true]);
        $this->putJson($url.'/'.$unsafe->getKey(), $proof)->assertConflict();
        $this->putJson($url.'/'.$reader->getKey(), $proof)->assertOk()
            ->assertExactJson(['data' => ['role_id' => $reader->getKey(), 'assigned' => true]]);
        $this->putJson($url.'/'.$reader->getKey(), $proof)->assertOk();
        $this->putJson($url.'/'.$activity->getKey(), $proof)->assertConflict();

        $this->assertSame($before, $member->refresh()->getAttributes());
        $this->assertFalse($member->can('access-admin'));
        $this->assertFalse($member->can('users.read'));
        $this->actingAs($member)->getJson('/api/v1/auth/session')->assertUnauthorized();
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id);
        $member->forceFill(['is_disabled' => true])->save();
        $this->travel(61)->seconds();
        $this->deleteJson($url.'/'.$reader->getKey(), $proof)->assertOk()
            ->assertExactJson(['data' => ['role_id' => $reader->getKey(), 'assigned' => false]]);
        $this->deleteJson($url.'/'.$reader->getKey(), $proof)->assertOk();
        $this->assertSame(2, DB::table('audit_log')->where('event', 'like', 'portal_role_assignment_changed')->count());
        $audit = AuditLog::query()->where('event', 'portal_role_assignment_changed')->latest('id')->firstOrFail();
        $this->assertSame($admin->id, $audit->causer_id);
        $this->assertSame($member->id, $audit->subject_id);
        $this->assertSame($reader->getKey(), $audit->properties->get('role_id'));
        $this->assertSame(['old' => ['assigned' => true], 'attributes' => ['assigned' => false]], $audit->attribute_changes->all());
    }

    public function test_flag_proof_reserved_role_and_foreign_team_constraints(): void
    {
        [$admin, $member, $scope] = $this->install(true);
        $role = $this->role($scope, 'viewer', 'users.read');
        $foreignId = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'other-fixture', 'name' => 'Other team']);
        $foreign = $this->role(['team_id' => $foreignId], 'other-viewer', 'users.read');
        $reserved = Role::query()->where($scope)->where('name', 'admin')->sole();
        $url = '/api/v1/users/'.$member->public_id.'/custom-roles';
        $proof = ['password' => self::PASSWORD];
        $this->getJson($url)->assertUnauthorized();
        $this->actingAs($admin)->withHeader('X-Expected-Account', $admin->public_id)->putJson($url.'/'.$foreign->getKey(), $proof)->assertNotFound();
        $this->putJson($url.'/'.$reserved->getKey(), $proof)->assertConflict();
        $this->putJson($url.'/'.$role->getKey(), ['password' => 'incorrect fixture'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        config(['auth.access.role_assignments_allowed' => false]);
        $this->getJson($url)->assertNotFound();
        $this->getJson('/api/v1/users')->assertOk()->assertJsonMissingPath('meta.custom_role_assignment_available');
        $this->assertSame(0, DB::table('audit_log')->where('event', 'like', 'portal_role_assignment_changed')->count());
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['default team' => [true], 'without teams' => [false]];
    }

    private function install(bool $teams): array
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate')->assertSuccessful();
        InstallationState::create($teams);
        $admin = User::factory()->create(['is_admin' => true, 'password' => self::PASSWORD]);
        $member = User::factory()->create();
        $this->seed(PermissionCatalogSeeder::class);

        return [$admin->refresh(), $member->refresh(), $teams ? ['team_id' => DB::table('teams')->where('slug', 'default')->value('id')] : []];
    }

    private function role(array $scope, string $name, string $permission): Role
    {
        $role = Role::query()->create($scope + ['name' => $name, 'guard_name' => 'web']);
        $role->syncPermissions([Permission::findByName($permission, 'web')]);

        return $role;
    }
}
