<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

final class SyncCatalogs extends Command
{
    protected $signature = 'sync:catalogs {--force : Allow both additive catalog syncs in production}';

    protected $description = 'Sync roles, permissions, and settings on an installed application';

    public function handle(): int
    {
        $force = $this->option('force');
        if (app()->isProduction() && ! $force) {
            $this->error('Syncing catalogs in production requires --force.');

            return self::FAILURE;
        }

        $options = ['--force' => $force];
        $this->info('1/2 Access catalog');
        if ($this->call('sync:access', $options) !== self::SUCCESS) {
            return self::FAILURE;
        }

        $this->info('2/2 Settings catalog');
        if ($this->call('sync:settings', $options) !== self::SUCCESS) {
            return self::FAILURE;
        }

        $this->info('Catalog sync complete. Existing settings and user assignments were preserved.');

        return self::SUCCESS;
    }
}
