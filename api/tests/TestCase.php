<?php

namespace Tests;

use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\DB;

abstract class TestCase extends BaseTestCase
{
    protected function clearInstallationReadiness(): void
    {
        InstallationState::query()->update(['payload->permission_catalog_ready_at' => null]);
    }

    /** @param array<string, mixed> $attributes */
    protected function createPortalAdmin(array $attributes = []): User
    {
        $user = User::factory()->create($attributes + ['is_admin' => true]);
        $claim = InstallationState::query();
        if (! $claim->exists()) {
            InstallationState::create(config('permission.teams'));
        }
        if (InstallationState::read()?->permission_catalog_ready_at === null) {
            app(PermissionCatalogSeeder::class)->run();
        } else {
            DB::transaction(fn () => app(PortalPermissions::class)->syncAccountAccess($user));
        }

        return $user;
    }
}
