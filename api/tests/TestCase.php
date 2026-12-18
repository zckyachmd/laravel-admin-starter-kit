<?php

namespace Tests;

use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationState;
use Database\Seeders\PermissionCatalogSeeder;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\ConfigurationUrlParser;
use Illuminate\Support\Facades\DB;
use LogicException;
use Spatie\Permission\Models\Role;

abstract class TestCase extends BaseTestCase
{
    protected function refreshApplication(): void
    {
        parent::refreshApplication();
        $default = $this->app['config']->get('database.default');
        $config = (new ConfigurationUrlParser)->parseConfiguration(
            $this->app['config']->get('database.connections.'.$default, []),
        );
        $disposable = match ($config['driver'] ?? null) {
            'sqlite' => ($config['database'] ?? null) === ':memory:',
            'mysql' => ($config['database'] ?? null) === 'admin_qa'
                && in_array($config['host'] ?? null, ['127.0.0.1', 'localhost'], true),
            'pgsql' => ($config['database'] ?? null) === 'admin_qa'
                && ($config['host'] ?? null) === '127.0.0.1'
                && ($config['username'] ?? null) === 'qa_admin'
                && filter_var($config['port'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1024, 'max_range' => 65535]]) !== false,
            default => false,
        };

        if (! $disposable) {
            $this->app = null;

            throw new LogicException('Refusing to run Laravel tests against a non-QA database. Use the documented QA command.');
        }
    }

    /** @param array<string, mixed> $attributes */
    protected function insertTeamFixture(array $attributes): string
    {
        $id = (string) \Illuminate\Support\Str::uuid7();
        DB::table('teams')->insert($attributes + ['id' => $id]);

        return $id;
    }

    protected function clearInstallationReadiness(): void
    {
        InstallationState::query()->update(['payload->permission_catalog_ready_at' => null]);
    }

    protected function enableSessionRealtime(): void
    {
        config([
            'realtime.enabled' => true,
            'app.url' => 'https://portal.example.test',
            'session.secure' => true,
            'queue.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => 'fixture_realtime_key',
            'broadcasting.connections.reverb.secret' => str_repeat('x', 32),
        ]);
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
            DB::transaction(function () use ($user): void {
                $access = app(PortalPermissions::class);
                if (! $user->is_disabled && ! $user->requires_setup) {
                    $access->grant($user);
                }
                $access->syncAccountAccess($user);
                if (config('permission.teams') === true) {
                    $scope = $access->roleDefinitionScope();
                    $role = Role::query()->where($scope)->where(['guard_name' => 'web', 'name' => 'admin'])->sole();
                    DB::table(config('permission.table_names.model_has_roles'))->insert($scope + [
                        'role_id' => $role->id, 'model_id' => $user->id, 'model_type' => $user->getMorphClass(),
                    ]);
                }
            });
        }

        return $user;
    }
}
