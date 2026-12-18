<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\Support\SpatieTeamUser;
use Tests\TestCase;

class TeamRoleScopeTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_spatie_keeps_grants_independent_for_same_named_team_roles(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $design = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']);
        $support = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
        $account = User::factory()->create();
        $user = SpatieTeamUser::query()->findOrFail($account->id);
        DB::table('team_memberships')->insert([
            ['team_id' => $design, 'user_id' => $user->id],
            ['team_id' => $support, 'user_id' => $user->id],
        ]);

        $read = Permission::findOrCreate('articles.read', 'web');
        $edit = Permission::findOrCreate('articles.edit', 'web');
        $designRole = Role::create(['team_id' => $design, 'name' => 'editor', 'guard_name' => 'web']);
        $supportRole = Role::create(['team_id' => $support, 'name' => 'editor', 'guard_name' => 'web']);
        $this->assertNotSame($designRole->id, $supportRole->id);
        $designRole->givePermissionTo($read, $edit);
        $supportRole->givePermissionTo($read);

        try {
            setPermissionsTeamId($design);
            $user->assignRole($designRole);

            setPermissionsTeamId($support);
            $user->unsetRelation('roles')->unsetRelation('permissions');
            $user->assignRole($supportRole);
            $this->assertTrue($user->hasPermissionTo($read));
            $this->assertFalse($user->hasPermissionTo($edit));

            setPermissionsTeamId($design);
            $user->unsetRelation('roles')->unsetRelation('permissions');
            $this->assertTrue($user->hasPermissionTo($read));
            $this->assertTrue($user->hasPermissionTo($edit));
            $this->assertSame([$designRole->id], $user->roles->modelKeys());
        } finally {
            setPermissionsTeamId(null);
        }
    }
}
