<?php

namespace App\Console\Commands;

use App\Platform\Auth\Access\PermissionCatalog;
use Database\Seeders\DemoSeeder;
use Database\Seeders\PermissionCatalogSeeder;
use DomainException;
use Illuminate\Console\CacheCommandMutex;
use Illuminate\Console\Command;
use Illuminate\Contracts\Console\Isolatable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class InstallApplication extends Command implements Isolatable
{
    protected $signature = 'app:install
        {--force : Run the installation in production}
        {--demo : Seed a disabled sample account in local or testing}';

    protected $description = 'Install or update the database, catalogs, and first administrator';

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

        if ($demo && ! app()->environment('local', 'testing')) {
            $this->error('Demo data is only available in local and testing environments.');

            return self::FAILURE;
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
        $this->info('1/4 Database migrations');
        $status = $this->call('migrate', $options);
        if ($status !== self::SUCCESS) {
            return $status;
        }

        if (! $this->checkPermissionMode($teams)) {
            return self::FAILURE;
        }

        $this->info('2/4 Application and settings defaults');
        $status = $this->call('db:seed', $options);
        if ($status !== self::SUCCESS) {
            return $status;
        }

        $status = $this->call('sync:settings', $options);
        if ($status !== self::SUCCESS) {
            return $status;
        }

        $this->info('3/4 First administrator');
        $status = $this->call('user:manage', [...$options, '--first-admin' => true]);
        if ($status === self::SUCCESS && $demo) {
            $status = $this->call('db:seed', ['--class' => DemoSeeder::class]);
        }

        if ($status === self::SUCCESS) {
            $this->info('4/4 Access catalog');
            $status = $this->call('db:seed', [...$options, '--class' => PermissionCatalogSeeder::class]);
            if ($status === self::SUCCESS) {
                $this->info('Installation complete. You can sign in to the Portal.');
            }
        }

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
        if (! Schema::hasTable('first_admin_claims')) {
            return true;
        }

        $claims = DB::table('first_admin_claims')->where('id', 1);
        if (! Schema::hasColumn('first_admin_claims', 'permission_teams')) {
            if (! $claims->exists()) {
                return true;
            }
            $this->error('Pre-RBAC installations are not adopted by app:install.');

            return false;
        }

        $claim = $claims->first(['permission_teams']);
        if ($claim === null || in_array($claim->permission_teams, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
            return true;
        }
        if ($claim->permission_teams === null) {
            $this->error('Pre-RBAC installations are not adopted by app:install.');

            return false;
        }

        $this->error('The installed permission.teams mode cannot be changed. Restore the original application configuration.');

        return false;
    }
}
