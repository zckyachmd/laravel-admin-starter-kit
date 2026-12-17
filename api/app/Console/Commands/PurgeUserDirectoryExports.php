<?php

namespace App\Console\Commands;

use App\Jobs\Users\PurgeUserDirectoryExport;
use App\Models\UserDirectoryExport;
use Illuminate\Console\Command;
use Throwable;

final class PurgeUserDirectoryExports extends Command
{
    protected $signature = 'users:purge-exports';

    protected $description = 'Remove expired user directory exports from private storage';

    public function handle(): int
    {
        $failed = false;
        foreach (UserDirectoryExport::query()->where('expires_at', '<=', now())->lazyById(100) as $export) {
            try {
                PurgeUserDirectoryExport::purge($export);
            } catch (Throwable) {
                // A future sweep can retry; do not log storage URLs or account data.
                $failed = true;
            }
        }

        if ($failed) {
            $this->error('Some expired exports could not be removed.');
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
