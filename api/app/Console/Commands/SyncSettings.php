<?php

namespace App\Console\Commands;

use App\Actions\Settings\SyncSettingsCatalog;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

final class SyncSettings extends Command
{
    protected $signature = 'sync:settings {--force : Allow syncing settings in production}';

    protected $description = 'Add missing instance settings without changing existing values';

    public function handle(SyncSettingsCatalog $sync): int
    {
        if (app()->isProduction() && ! $this->option('force')) {
            $this->error('Syncing instance settings in production requires --force.');

            return self::FAILURE;
        }

        if (! Schema::hasTable('settings')) {
            $this->error('Migrate the application database before syncing instance settings.');

            return self::FAILURE;
        }

        $added = $sync();
        $label = $added === 1 ? 'setting' : 'settings';
        $this->info($added === 0
            ? 'Instance settings are up to date. No changes made.'
            : "Added {$added} missing instance {$label}. Existing values were preserved.");

        return self::SUCCESS;
    }
}
