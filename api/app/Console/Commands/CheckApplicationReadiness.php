<?php

namespace App\Console\Commands;

use App\Platform\Installation\InstallationState;
use Illuminate\Console\Command;
use Illuminate\Database\Migrations\Migrator;
use Illuminate\Support\Facades\Schema;
use Throwable;

final class CheckApplicationReadiness extends Command
{
    protected $signature = 'app:ready';

    protected $description = 'Check database schema, access catalog and queue storage without changing application data';

    public function handle(Migrator $migrator): int
    {
        try {
            if (! $migrator->repositoryExists()) {
                $this->error('Database schema is not installed.');

                return self::FAILURE;
            }

            $migrationFiles = array_keys($migrator->getMigrationFiles([database_path('migrations'), ...$migrator->paths()]));
            $recorded = $migrator->getRepository()->getRan();
            if ($migrationFiles === [] || array_diff($migrationFiles, $recorded) || array_diff($recorded, $migrationFiles)) {
                $this->error('Database migration history does not match this release.');

                return self::FAILURE;
            }

            $state = InstallationState::read();
            if ($state === null || $state->permission_catalog_ready_at === null
                || $state->permission_teams !== config('permission.teams')) {
                $this->error('The installed access catalog or team mode is not ready.');

                return self::FAILURE;
            }

            // This gate verifies the database-backed queue used by the shipped worker.
            // It does not reach a broker, enqueue work, or claim an active worker.
            $queue = config('queue.connections.'.config('queue.default'));
            if (! is_array($queue) || ($queue['driver'] ?? null) !== 'database'
                || ! is_string($queue['table'] ?? null)
                || ! Schema::connection($queue['connection'] ?? null)->hasColumns(
                    $queue['table'], ['id', 'queue', 'payload', 'attempts', 'reserved_at', 'available_at', 'created_at'],
                )) {
                $this->error('Database queue storage is not ready.');

                return self::FAILURE;
            }
        } catch (Throwable) {
            $this->error('Readiness could not be verified. Check the private application configuration and database.');

            return self::FAILURE;
        }

        $this->info('Database schema, access catalog and database queue storage are ready.');

        return self::SUCCESS;
    }
}
