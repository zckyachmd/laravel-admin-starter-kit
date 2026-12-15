<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PermissionCatalogSeederTest extends TestCase
{
    #[DataProvider('modes')]
    public function test_snapshot_preserves_legacy_roles_and_statuses_in_both_schema_variants(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate')->assertSuccessful();
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => $teams]);

        $admin = User::factory()->create(['is_admin' => true]);
        $disabledAdmin = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $member = User::factory()->create();
        $disabledMember = User::factory()->create(['is_disabled' => true, 'requires_setup' => true]);
        $before = User::query()->orderBy('id')->get()->map->getAttributes()->all();

        $this->seed(PermissionCatalogSeeder::class);
        $this->seed(PermissionCatalogSeeder::class);

        $this->assertDatabaseCount('roles', 2);
        $this->assertDatabaseCount('permissions', 10);
        $this->assertDatabaseCount('model_has_roles', 4);
        $this->assertDatabaseCount('model_has_permissions', 0);
        $this->assertDatabaseCount('role_has_permissions', 10);
        $roleId = DB::table('roles')->where('name', 'admin')->where('guard_name', 'web')->value('id');
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $admin->id, 'role_id' => $roleId]);
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $disabledAdmin->id, 'role_id' => $roleId]);
        $memberId = DB::table('roles')->where('name', 'member')->where('guard_name', 'web')->value('id');
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $member->id, 'role_id' => $memberId]);
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $disabledMember->id, 'role_id' => $memberId]);
        $this->assertSame($before, User::query()->orderBy('id')->get()->map->getAttributes()->all());

        $this->assertTrue(Gate::forUser($admin)->allows('access-admin'));
        $this->assertFalse(Gate::forUser($disabledAdmin)->allows('access-admin'));
        $this->assertFalse(Gate::forUser($member)->allows('access-admin'));
        $this->assertFalse(Gate::forUser($admin)->allows('portal.access'));

        if ($teams) {
            $this->assertDatabaseCount('portal_teams', 1);
            $this->assertDatabaseCount('portal_team_memberships', 4);
            $team = DB::table('portal_teams')->where('slug', 'default')->value('id');
            $this->assertSame(4, DB::table('model_has_roles')->where('team_id', $team)->count());
        } else {
            $this->assertFalse(Schema::hasTable('portal_teams'));
            $this->assertFalse(Schema::hasColumn('model_has_roles', 'team_id'));
        }
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['with teams' => [true], 'without teams' => [false]];
    }
}
