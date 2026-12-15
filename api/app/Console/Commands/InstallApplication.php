<?php

namespace App\Console\Commands;

use App\Auth\Access\PermissionCatalog;
use App\Models\User;
use App\Rules\BcryptPassword;
use Database\Seeders\DemoSeeder;
use Database\Seeders\PermissionCatalogSeeder;
use DomainException;
use Illuminate\Console\CacheCommandMutex;
use Illuminate\Console\Command;
use Illuminate\Contracts\Console\Isolatable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

class InstallApplication extends Command implements Isolatable
{
    protected $signature = 'app:install
        {--force : Run the installation in production}
        {--demo : Seed a disabled sample account in local or testing}';

    protected $description = 'Migrate the database, seed application defaults, and provision the first admin';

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
            || (Schema::hasColumn('first_admin_claims', 'permission_teams') && ! $this->checkPermissionMode($teams))) {
            return self::FAILURE;
        }

        $options = ['--force' => $force];
        $status = $this->call('migrate', $options);
        if ($status !== self::SUCCESS) {
            return $status;
        }

        // Adopt the fixed configuration only when this is an existing pre-RBAC install.
        DB::table('first_admin_claims')->where('id', 1)->whereNull('permission_teams')
            ->update(['permission_teams' => $teams]);
        if (! $this->checkPermissionMode($teams)) {
            return self::FAILURE;
        }

        $status = $this->call('db:seed', $options);
        if ($status !== self::SUCCESS) {
            return $status;
        }

        $status = $this->call('sync:settings', $options);
        if ($status !== self::SUCCESS) {
            return $status;
        }

        $status = $this->provisionFirstAdmin($teams);
        if ($status === self::SUCCESS && $demo) {
            $status = $this->call('db:seed', ['--class' => DemoSeeder::class]);
        }

        if ($status === self::SUCCESS) {
            return $this->call('db:seed', [...$options, '--class' => PermissionCatalogSeeder::class]);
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
        $saved = DB::table('first_admin_claims')->where('id', 1)->value('permission_teams');
        if ($saved === null || in_array($saved, $teams ? [true, 1, '1'] : [false, 0, '0'], true)) {
            return true;
        }

        $this->error('The installed permission.teams mode cannot be changed. Restore the original application configuration.');

        return false;
    }

    private function provisionFirstAdmin(bool $teams): int
    {
        $hasUsers = User::query()->exists();

        if (DB::table('first_admin_claims')->exists()) {
            $this->info('First admin was already provisioned.');

            return self::SUCCESS;
        }

        if ($hasUsers) {
            $this->error('First-admin setup requires an empty users table.');

            return self::FAILURE;
        }

        if (! $this->input->isInteractive()) {
            $this->error('First-admin setup requires an interactive terminal.');

            return self::FAILURE;
        }

        $name = trim((string) $this->ask('Admin name'));
        $email = Str::lower(trim((string) $this->ask('Admin email')));
        $minimum = (int) config('account.password_min_length');
        $password = $this->secret("Admin password (at least {$minimum} characters)", false);
        $confirmation = $this->secret('Confirm admin password', false);

        $validator = Validator::make(compact('name', 'email', 'password') + ['password_confirmation' => $confirmation], [
            'name' => 'required|string|max:255',
            'email' => config('account.email_rules'),
            'password' => ['bail', 'required', 'string', new BcryptPassword, Password::defaults(), 'confirmed'],
        ]);

        if ($validator->fails() || ! is_string($password)) {
            $this->error("Invalid name, email, or password. Use a matching password of {$minimum} or more characters and at most 72 bytes.");

            return self::FAILURE;
        }

        $created = DB::transaction(function () use ($name, $email, $password, $teams): ?bool {
            try {
                DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => $teams]);
            } catch (UniqueConstraintViolationException) {
                return false;
            }

            $user = new User(['name' => $name, 'email' => $email, 'password' => Hash::make($password)]);
            $user->is_admin = true;

            if (! $user->save()) {
                DB::table('first_admin_claims')->where('id', 1)->delete();

                return null;
            }

            return true;
        });

        if ($created === null) {
            $this->error('First-admin creation was cancelled.');

            return self::FAILURE;
        }

        if (! $this->checkPermissionMode($teams)) {
            return self::FAILURE;
        }

        $this->info($created ? 'First admin provisioned.' : 'First admin was already provisioned.');

        return self::SUCCESS;
    }
}
