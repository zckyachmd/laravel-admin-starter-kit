<?php

namespace Database\Seeders;

use App\Models\Team;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Development\LocalUsersDemo;
use Database\Factories\DemoRoleFactory;
use Database\Factories\TeamFactory;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Spatie\Permission\Models\Role;

/** Called by UsersDemoSeeder inside the shared fixture transaction, never by db:seed directly. */
final class AccessDemoSeeder
{
    private const OWN = [PermissionCatalog::ACCESS, PermissionCatalog::MANAGE_OWN_ACCOUNT];

    /** @return array<string, array{slug: string, roles: array<string, list<string>>}> */
    private static function teams(string $cohort): array
    {
        return match ($cohort) {
            'base' => [
                'Demo Operasional' => ['slug' => 'users-demo-operations', 'roles' => ['demo-member' => self::OWN, 'demo-reviewer' => []]],
                'Demo Dukungan & Layanan Internal' => ['slug' => 'users-demo-support', 'roles' => ['demo-member' => self::OWN, 'demo-reviewer' => []]],
            ],
            'access' => [
                'Demo Editorial' => ['slug' => 'users-demo-editorial', 'roles' => ['demo-contributor' => self::OWN]],
                'Demo Proyek' => ['slug' => 'users-demo-projects', 'roles' => ['demo-contributor' => [PermissionCatalog::ACCESS]]],
            ],
        };
    }

    /** @return list<string> */
    public function slugs(string $cohort): array
    {
        return array_column(self::teams($cohort), 'slug');
    }

    /** @return array{teams: array<string, int>, roles: array<string, array<string, int>>} */
    public function create(string $cohort): array
    {
        LocalUsersDemo::assertCanSeed();
        if (DB::connection()->transactionLevel() < 1) {
            throw new RuntimeException('Create Users demo access only in the fixture transaction.');
        }

        $teams = $roles = [];
        $teamKey = config('permission.column_names.team_foreign_key');
        if ($cohort === 'base') {
            $default = Team::query()->active()->where('slug', 'default')->lockForUpdate()->first();
            if ($default === null || Role::query()->where([
                $teamKey => $default->getKey(), 'name' => 'users-demo-member', 'guard_name' => 'web',
            ])->exists()) {
                throw new RuntimeException('The default team is missing or its reserved Users demo role already exists. Nothing was changed.');
            }
            $teams['default'] = (int) $default->getKey();
            $roles['default']['users-demo-member'] = $this->role($teams['default'], 'users-demo-member', self::OWN);
        }
        foreach (self::teams($cohort) as $name => ['slug' => $slug, 'roles' => $definitions]) {
            $team = TeamFactory::new()->create(compact('slug', 'name'));
            $teams[$slug] = (int) $team->getKey();
            foreach ($definitions as $roleName => $permissions) {
                $roles[$slug][$roleName] = $this->role($teams[$slug], $roleName, $permissions);
            }
        }

        return compact('teams', 'roles');
    }

    /** @param list<string> $permissions */
    private function role(int $team, string $name, array $permissions): int
    {
        if (array_diff($permissions, self::OWN) !== []) {
            throw new RuntimeException('Users demo roles may only grant Portal and own-account access.');
        }

        $role = DemoRoleFactory::new()->create([
            config('permission.column_names.team_foreign_key') => $team, 'name' => $name,
        ]);
        $role->givePermissionTo($permissions);

        return (int) $role->getKey();
    }
}
