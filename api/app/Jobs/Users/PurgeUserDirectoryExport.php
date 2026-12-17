<?php

namespace App\Jobs\Users;

use App\Actions\Users\UserExportFiles;
use App\Models\UserDirectoryExport;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class PurgeUserDirectoryExport implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $timeout = 30;

    public function __construct(public readonly string $exportId)
    {
        $this->onConnection('database')->onQueue('default')->beforeCommit();
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return [60, 300];
    }

    public function handle(): void
    {
        $export = UserDirectoryExport::query()->find($this->exportId);
        if ($export === null) {
            return;
        }
        if ($export->expires_at->isFuture()) {
            $this->release($export->expires_at);

            return;
        }

        self::purge($export);
    }

    public static function purge(UserDirectoryExport $export): void
    {
        UserExportFiles::remove($export);
        $export->delete();
    }
}
