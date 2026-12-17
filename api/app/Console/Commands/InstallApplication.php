<?php

namespace App\Console\Commands;

use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Development\LocalUsersDemo;
use App\Platform\Installation\InstallationDefaults;
use App\Platform\Installation\InstallationState;
use Database\Seeders\DemoSeeder;
use DomainException;
use Illuminate\Console\CacheCommandMutex;
use Illuminate\Console\Command;
use Illuminate\Contracts\Console\Isolatable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

class InstallApplication extends Command implements Isolatable
{
    protected $signature = 'app:install
        {--force : Run the installation in production}
        {--password-stdin : Read one initial Admin password from redirected standard input}
        {--demo : Seed local demo fixtures after installation}';

    protected $description = 'Migrate the database, seed defaults, and initialize the first administrator and access catalog';

    protected $isolated = true;

    protected $isolatedExitCode = self::FAILURE;

    protected function commandIsolationMutex(): CacheCommandMutex
    {
        // The default database cache may not exist until the installer migrates it.
        return $this->laravel->make(CacheCommandMutex::class)->useStore('file');
    }

    public function handle(): int
    {
        $demo = $this->option('demo');
        $force = $this->option('force');

        if ($demo) {
            try {
                LocalUsersDemo::assertCanSeed();
            } catch (RuntimeException $error) {
                $this->error($error->getMessage());

                return self::FAILURE;
            }
            if (config('permission.teams') !== true || config('auth.access.team_workspace_enabled') !== true) {
                $this->error('Demo fixtures require Teams to be enabled.');

                return self::FAILURE;
            }
        }

        if (app()->isProduction() && ! $force) {
            $this->error('Production installation requires --force.');

            return self::FAILURE;
        }

        try {
            PermissionCatalog::configured();
        } catch (DomainException $error) {
            $this->error($error->getMessage());

            return self::FAILURE;
        }

        $teams = config('permission.teams');
        if (! is_bool($teams)) {
            $this->error('The application must configure permission.teams as a boolean before installation.');

            return self::FAILURE;
        }
        if (! $this->checkPermissionSchema($teams)
            || ! $this->checkPermissionMode($teams)) {
            return self::FAILURE;
        }

        $options = ['--force' => $force];
        $this->info('1/4  Database migrations');
        $status = $this->call('migrate', $options);
        if ($status !== self::SUCCESS) {
            return $this->stopAt('database migrations', $status);
        }

        if (! $this->checkPermissionMode($teams)) {
            return self::FAILURE;
        }

        $this->info('2/4  Application defaults and instance settings');
        $status = $this->call('sync:settings', $options);
        if ($status !== self::SUCCESS) {
            return $this->stopAt('instance settings', $status);
        }

        if ($teams && ! DB::table('teams')->where('slug', 'default')->exists()) {
            try {
                InstallationDefaults::teamName();
            } catch (DomainException $error) {
                $this->error($error->getMessage());

                return self::FAILURE;
            }
        }

        $this->info('3/4  First administrator');
        $status = $this->call('user:manage', [
            ...$options, '--first-admin' => true, '--password-stdin' => $this->option('password-stdin'),
        ]);
        if ($status !== self::SUCCESS) {
            return $this->stopAt('first administrator setup', $status);
        }

        $this->info('4/4  Access catalog');
        $status = $this->call('db:seed', $options);
        if ($status !== self::SUCCESS) {
            return $this->stopAt('access catalog', $status);
        }

        if ($demo) {
            $this->info('     Optional demo: Users and Access fixtures');
            $status = $this->call('db:seed', ['--class' => DemoSeeder::class]);
            if ($status !== self::SUCCESS) {
                return $this->stopAt('demo data', $status);
            }
        }

        $this->newLine();
        $this->info('Installation complete. Sign in to the Portal with the first administrator account.');
        $this->line('Access catalog initialization is complete. Apply reviewed access additions separately with sync:access.');

        return self::SUCCESS;
    }

    private function stopAt(string $step, int $status): int
    {
        $this->error("Installation stopped at {$step}.");
        $this->line('Address the error above, then rerun app:install with the same options. Do not reset the database.');

        return $status;
    }

    private function checkPermissionSchema(bool $teams): bool
    {
        $table = config('permission.table_names.model_has_roles');
        if (! Schema::hasTable($table) || Schema::hasColumn($table, config('permission.column_names.team_foreign_key')) === $teams) {
            return true;
        }

        $this->error('The migrated permission schema does not match permission.teams. Restore the original application configuration.');

        return false;
    }

    private function checkPermissionMode(bool $teams): bool
    {
        if (! Schema::hasTable(InstallationState::TABLE) || ! InstallationState::query()->exists()) {
            return true;
        }

        $state = InstallationState::read();
        if ($state?->permission_teams === $teams) {
            return true;
        }
        if ($state === null) {
            $this->error('Installation state is invalid. Restore it before running app:install.');

            return false;
        }

        $this->error('The installed permission.teams mode cannot be changed. Restore the original application configuration.');

        return false;
    }
}
