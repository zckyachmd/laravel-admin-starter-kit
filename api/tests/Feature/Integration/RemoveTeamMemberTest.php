<?php

namespace Tests\Feature\Integration;

use App\Actions\Teams\RemoveTeamMember;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class RemoveTeamMemberTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_removal_is_idempotent_and_never_touches_another_team(): void
    {
        [$team, $otherTeam, $admin, $member, $role] = $this->fixture();
        $otherRole = Role::create(['team_id' => $otherTeam, 'name' => 'admin', 'guard_name' => 'web']);
        $member->teams()->attach([$team, $otherTeam]);
        $this->assign($member, $team, $role);
        $this->assign($member, $otherTeam, $otherRole);
        $action = app(RemoveTeamMember::class);

        $this->assertTrue($action->execute($team, $member->id));
        $this->assertFalse($action->execute($team, $member->id));
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $team, 'user_id' => $member->id]);
        $this->assertDatabaseMissing('model_has_roles', ['team_id' => $team, 'model_id' => $member->id]);
        $this->assertDatabaseHas('team_memberships', ['team_id' => $otherTeam, 'user_id' => $member->id]);
        $this->assertDatabaseHas('model_has_roles', ['team_id' => $otherTeam, 'model_id' => $member->id]);
        $this->assertDatabaseHas('model_has_roles', ['team_id' => $team, 'model_id' => $admin->id]);
        $this->assertDatabaseHas('users', ['id' => $member->id, 'is_disabled' => false]);
    }

    public function test_removal_refuses_when_other_admins_are_disabled_or_setup_incomplete(): void
    {
        [$team, , $admin, $member, $role] = $this->fixture();
        $member->forceFill(['is_disabled' => true])->save();
        $pending = User::factory()->create(['requires_setup' => true]);
        $member->teams()->attach($team);
        $pending->teams()->attach($team);
        $this->assign($member, $team, $role);
        $this->assign($pending, $team, $role);

        try {
            app(RemoveTeamMember::class)->execute($team, $admin->id);
            $this->fail('Expected the last active Admin to be protected.');
        } catch (DomainException $exception) {
            $this->assertSame('The team must retain an active Admin with the complete catalog.', $exception->getMessage());
        }

        $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $admin->id]);
        $this->assertDatabaseHas('model_has_roles', ['team_id' => $team, 'model_id' => $admin->id]);
    }

    /** @return array{int, int, User, User, Role} */
    private function fixture(): array
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        InstallationState::create(true);
        InstallationState::markCatalogReady(now('UTC')->toDateTimeString());
        $team = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']);
        $otherTeam = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
        $admin = User::factory()->create();
        $member = User::factory()->create();
        $admin->teams()->attach($team);
        $role = Role::create(['team_id' => $team, 'name' => 'admin', 'guard_name' => 'web']);
        foreach (PermissionCatalog::configured()['roles']['admin'] as $name) {
            $role->givePermissionTo(Permission::findOrCreate($name, 'web'));
        }
        $this->assign($admin, $team, $role);

        return [$team, $otherTeam, $admin, $member, $role];
    }

    private function assign(User $user, int $team, Role $role): void
    {
        DB::table('model_has_roles')->insert([
            'team_id' => $team, 'model_type' => $user->getMorphClass(), 'model_id' => $user->id, 'role_id' => $role->id,
        ]);
    }
}
