<?php

namespace Tests;

use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\DB;

abstract class TestCase extends BaseTestCase
{
    /** @param array<string, mixed> $attributes */
    protected function createPortalAdmin(array $attributes = []): User
    {
        $user = User::factory()->create($attributes + ['is_admin' => true]);
        $claim = DB::table('first_admin_claims')->where('id', 1);
        DB::table('first_admin_claims')->insertOrIgnore(['id' => 1, 'permission_teams' => config('permission.teams')]);
        if ($claim->value('permission_catalog_ready_at') === null) {
            app(PermissionCatalogSeeder::class)->run();
        } else {
            DB::transaction(fn () => app(PortalPermissions::class)->syncAccountAccess($user));
        }

        return $user;
    }
}
