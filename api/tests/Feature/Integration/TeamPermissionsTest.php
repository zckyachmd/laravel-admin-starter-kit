<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Installation\InstallationState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamPermissionsTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_same_named_roles_keep_grants_within_their_teams_and_batch_matches_single_checks(): void
    {
        [$design, $support] = $this->seedTeams();
        $account = User::factory()->create();
        $second = User::factory()->create();
        $disabled = User::factory()->create(['is_disabled' => true]);
        $pending = User::factory()->create(['requires_setup' => true]);
        $designEditor = $this->role($design, 'editor', PermissionCatalog::ACCESS, PermissionCatalog::EXPORT_USERS);
        $supportEditor = $this->role($support, 'editor', PermissionCatalog::ACCESS, PermissionCatalog::READ_USERS);
        $this->assertNotSame($designEditor->id, $supportEditor->id);

        $this->enroll($account, $design, $designEditor);
        $this->enroll($account, $support, $supportEditor);
        $this->enroll($second, $support, $supportEditor);
        $this->enroll($disabled, $design, $designEditor);
        $this->enroll($pending, $design, $designEditor);
        $permissions = app(TeamPermissions::class);

        $previous = getPermissionsTeamId();
        setPermissionsTeamId($support);
        try {
            $this->assertTrue($permissions->allows($account, $design, PermissionCatalog::EXPORT_USERS));
            $this->assertFalse($permissions->allows($account, $design, PermissionCatalog::READ_USERS));
            $this->assertTrue($permissions->allows($account, $support, PermissionCatalog::READ_USERS));
            $this->assertFalse($permissions->allows($account, $support, PermissionCatalog::EXPORT_USERS));
            $this->assertFalse($permissions->allows($second, $design));
            $this->assertSame($support, getPermissionsTeamId());
        } finally {
            setPermissionsTeamId($previous);
        }

        $candidates = [$pending->id, $second->id, $account->id, $disabled->id, $account->id];
        DB::enableQueryLog();
        DB::flushQueryLog();
        try {
            $this->assertSame([$account->id], $permissions->allowedAccountIds($design, $candidates, PermissionCatalog::EXPORT_USERS));
            $this->assertCount(2, DB::getQueryLog());
        } finally {
            DB::disableQueryLog();
        }
        $this->assertSame([$account->id, $second->id], $permissions->allowedAccountIds($support, $candidates, PermissionCatalog::READ_USERS));
    }

    public function test_revocations_are_checked_from_persisted_membership_and_grants(): void
    {
        [$design] = $this->seedTeams();
        $account = User::factory()->create();
        $entry = $this->role($design, 'entry', PermissionCatalog::ACCESS);
        $reader = $this->role($design, 'reader', PermissionCatalog::READ_USERS);
        $this->enroll($account, $design, $entry);
        $this->assign($account, $design, $reader);
        $permissions = app(TeamPermissions::class);
        $this->assertTrue($permissions->allows($account, $design, PermissionCatalog::READ_USERS));

        $reader->revokePermissionTo(PermissionCatalog::READ_USERS);
        $this->assertFalse($permissions->allows($account, $design, PermissionCatalog::READ_USERS));
        $this->assertTrue($permissions->allows($account, $design));

        DB::table('teams')->where('id', $design)->update(['archived_at' => now('UTC')]);
        $this->assertFalse($permissions->allows($account, $design));
        DB::table('teams')->where('id', $design)->update(['archived_at' => null]);

        DB::table('team_memberships')->where('team_id', $design)->where('user_id', $account->id)->delete();
        $this->assertFalse($permissions->allows($account, $design));
    }

    public function test_no_direct_wildcard_global_or_wrong_team_grant_can_replace_a_scoped_role(): void
    {
        [$design, $support] = $this->seedTeams();
        $account = User::factory()->create(['is_admin' => true]);
        $entry = $this->role($design, 'entry', PermissionCatalog::ACCESS);
        $this->enroll($account, $design, $entry);
        $edit = Permission::findByName(PermissionCatalog::EXPORT_USERS, 'web');
        $wildcard = Permission::findOrCreate('users.*', 'web');
        $entry->givePermissionTo($wildcard);
        config(['permission.enable_wildcard_permission' => true]);
        DB::table('model_has_permissions')->insert([
            'permission_id' => $edit->id,
            'model_type' => $account->getMorphClass(),
            'model_id' => $account->id,
            'team_id' => $design,
        ]);
        $localRole = $this->role($support, 'editor', PermissionCatalog::EXPORT_USERS);
        $sharedRole = $this->role(null, 'instance-editor', PermissionCatalog::EXPORT_USERS);
        $this->assign($account, $design, $localRole);
        $this->assign($account, $design, $sharedRole);

        $permissions = app(TeamPermissions::class);
        $this->assertTrue($permissions->allows($account, $design));
        $this->assertFalse($permissions->allows($account, $design, PermissionCatalog::EXPORT_USERS));
        $this->assertFalse($permissions->allows($account, $design, 'users.*'));
        $this->assertFalse($permissions->allows($account, $support));

        $this->clearInstallationReadiness();
        $this->assertFalse($permissions->allows($account, $design));

        foreach ([1, ''] as $malformed) {
            InstallationState::query()->update(['payload->permission_catalog_ready_at' => $malformed]);
            $this->assertFalse($permissions->allows($account, $design));
        }
        InstallationState::query()->update(['payload->permission_teams' => 1, 'payload->permission_catalog_ready_at' => '2026-12-16 02:30:00']);
        $this->assertFalse($permissions->allows($account, $design));
        InstallationState::query()->update(['payload->permission_teams' => true, 'locked' => false]);
        $this->assertFalse($permissions->allows($account, $design));

    }

    public function test_teams_disabled_does_not_query_team_tables(): void
    {
        config(['permission.teams' => false]);
        $this->migratePermissionSchema();
        $account = $this->createPortalAdmin();
        $this->assertFalse(app(TeamPermissions::class)->allows($account, 1));
    }

    /** @return array{int, int} */
    private function seedTeams(): array
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $this->createPortalAdmin();

        return [
            DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']),
            DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']),
        ];
    }

    private function role(?int $teamId, string $name, string ...$grants): Role
    {
        $role = Role::query()->create(['team_id' => $teamId, 'name' => $name, 'guard_name' => 'web']);
        $role->givePermissionTo($grants);

        return $role;
    }

    private function enroll(User $user, int $teamId, Role $role): void
    {
        DB::table('team_memberships')->insert(['team_id' => $teamId, 'user_id' => $user->id]);
        $this->assign($user, $teamId, $role);
    }

    private function assign(User $user, int $teamId, Role $role): void
    {
        DB::table('model_has_roles')->insert([
            'role_id' => $role->id,
            'model_type' => $user->getMorphClass(),
            'model_id' => $user->id,
            'team_id' => $teamId,
        ]);
    }
}
