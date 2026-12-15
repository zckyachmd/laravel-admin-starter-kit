<?php

namespace App\Console\Commands;

use App\Actions\Settings\SyncSettingsCatalog;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

final class SyncSettings extends Command
{
    protected $signature = 'sync:settings {--force : Allow syncing settings in production}';

    protected $description = 'Add missing portal settings without changing existing values';

    public function handle(SyncSettingsCatalog $sync): int
    {
        if (app()->isProduction() && ! $this->option('force')) {
            $this->error('Syncing portal settings in production requires --force.');

            return self::FAILURE;
        }

        if (! Schema::hasTable('portal_settings')) {
            $this->error('Migrate the application database before syncing portal settings.');

            return self::FAILURE;
        }

        $added = $sync();
        $this->info("Added {$added} missing portal setting(s). Existing values were preserved.");

        return self::SUCCESS;
    }
}
