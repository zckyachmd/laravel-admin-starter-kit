<?php

namespace Database\Seeders;

use App\Actions\Teams\AddTeamMember;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Development\LocalUsersDemo;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

final class UsersDemoSeeder extends Seeder
{
    private const TEAMS = [
        'users-demo-operations' => 'Demo Operasional',
        'users-demo-support' => 'Demo Dukungan & Layanan Internal',
    ];

    private const USERS = [
        'nadia' => ['name' => 'Nadia Putri', 'verified' => true, 'disabled' => false, 'teams' => [
            'users-demo-operations' => ['demo-member', 'demo-reviewer'],
            'users-demo-support' => ['demo-member'],
        ]],
        'rafi' => ['name' => 'Rafi Pratama', 'verified' => false, 'disabled' => false, 'teams' => [
            'default' => ['users-demo-member'],
            'users-demo-operations' => ['demo-member'],
        ]],
        'long-name' => ['name' => 'Dewi Ayu Maheswari Ramadhani Kusumawardhani', 'verified' => true, 'disabled' => false, 'teams' => [
            'users-demo-support' => ['demo-member'],
        ]],
        'without-team' => ['name' => 'Satria Kurniawan', 'verified' => false, 'disabled' => false, 'teams' => []],
        'disabled' => ['name' => 'Maya Larasati', 'verified' => true, 'disabled' => true, 'teams' => []],
    ];

    /** @return array<string, string> Exact reserved fixture email-to-name pairs. */
    public static function identities(): array
    {
        $identities = [];
        foreach (self::USERS as $key => $fixture) {
            $identities[$key.LocalUsersDemo::EMAIL_DOMAIN] = $fixture['name'];
        }

        return $identities;
    }

    public function run(): void
    {
        LocalUsersDemo::assertCanSeed();

        $created = DB::transaction(function (): bool {
            $claim = InstallationState::read(lock: true);
            if (config('permission.teams') !== true || config('auth.access.team_workspace_enabled') !== true
                || $claim?->permission_teams !== true || $claim->permission_catalog_ready_at === null) {
                throw new RuntimeException('Install the application with Teams enabled before seeding Users demo fixtures.');
            }

            $existingUsers = User::query()->whereIn(DB::raw('LOWER(email)'), array_map(
                fn (string $key): string => $key.LocalUsersDemo::EMAIL_DOMAIN, array_keys(self::USERS),
            ))->count();
            $existingTeams = Team::query()->whereIn('slug', array_keys(self::TEAMS))->count();
            if ($existingUsers === count(self::USERS) && $existingTeams === count(self::TEAMS)) {
                return false; // Never recreate memberships or reset passwords on a rerun.
            }
            if ($existingUsers > 0 || $existingTeams > 0) {
                throw new RuntimeException('Users demo namespace is partially occupied. Nothing was changed; use a fresh local fixture database.');
            }

            $teamKey = config('permission.column_names.team_foreign_key');
            $default = Team::query()->active()->where('slug', 'default')->lockForUpdate()->first();
            if ($default === null || Role::query()->where([
                $teamKey => $default->getKey(), 'name' => 'users-demo-member', 'guard_name' => 'web',
            ])->exists()) {
                throw new RuntimeException('The default team is missing or its reserved Users demo role already exists. Nothing was changed.');
            }

            $grants = [PermissionCatalog::ACCESS, PermissionCatalog::MANAGE_OWN_ACCOUNT];
            $defaultRole = Role::query()->create([
                $teamKey => $default->getKey(), 'name' => 'users-demo-member', 'guard_name' => 'web',
            ]);
            $defaultRole->givePermissionTo($grants);
            $teams = ['default' => (int) $default->getKey()];
            $roles = ['default' => ['users-demo-member' => (int) $defaultRole->getKey()]];
            foreach (self::TEAMS as $slug => $name) {
                $team = new Team;
                if (! $team->forceFill(compact('slug', 'name'))->save()) {
                    throw new RuntimeException('Users demo team creation was cancelled.');
                }
                $teams[$slug] = (int) $team->getKey();
                foreach (['demo-member' => $grants, 'demo-reviewer' => []] as $roleName => $permissions) {
                    $role = Role::query()->create([$teamKey => $team->getKey(), 'name' => $roleName, 'guard_name' => 'web']);
                    $role->givePermissionTo($permissions);
                    $roles[$slug][$roleName] = (int) $role->getKey();
                }
            }

            foreach (self::USERS as $key => $fixture) {
                $user = new User(['name' => $fixture['name'], 'email' => $key.LocalUsersDemo::EMAIL_DOMAIN, 'password' => 'password']);
                if (! $user->forceFill([
                    'is_admin' => false, 'is_disabled' => $fixture['disabled'], 'requires_setup' => false,
                    'email_verified_at' => $fixture['verified'] ? now('UTC') : null,
                ])->save()) {
                    throw new RuntimeException('Users demo account creation was cancelled.');
                }
                foreach ($fixture['teams'] as $slug => $names) {
                    // Accounts are new; the only existing team allowed is the explicitly locked default team.
                    AddTeamMember::attach($teams[$slug], $user);
                    foreach ($names as $name) {
                        DB::table(config('permission.table_names.model_has_roles'))->insert([
                            $teamKey => $teams[$slug],
                            config('permission.column_names.model_morph_key') => $user->id,
                            config('permission.column_names.role_pivot_key') ?? 'role_id' => $roles[$slug][$name],
                            'model_type' => $user->getMorphClass(),
                        ]);
                    }
                }
            }

            return true;
        });

        if ($created) {
            app(PermissionRegistrar::class)->forgetCachedPermissions();
        }
        $this->command?->info($created ? 'Users demo fixtures created.' : 'Users demo namespace already exists. Nothing was changed.');
    }
}
