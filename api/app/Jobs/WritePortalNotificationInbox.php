<?php

namespace App\Jobs;

use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\PortalNotificationType;
use App\Platform\Notifications\WritePortalNotificationBatch;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use RuntimeException;

final class WritePortalNotificationInbox implements ShouldQueue
{
    use Queueable;

    public const string QUEUE = 'notifications';

    public int $timeout = 30;

    public int $tries = 3;

    public function __construct(
        public readonly string $dispatchId,
        public readonly PortalNotificationType $type,
        public readonly NotificationAudience $audience,
        public readonly bool $webPush,
        public readonly int $cursor = 0,
    ) {
        $this->onConnection('database')->onQueue(self::QUEUE)->beforeCommit();
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return [2, 10];
    }

    public static function requireTransactionalQueue(): void
    {
        $queueDatabase = config('queue.connections.database.connection') ?? DB::getDefaultConnection();
        if (config('queue.connections.database.driver') !== 'database' || $queueDatabase !== DB::getDefaultConnection()) {
            throw new RuntimeException('The notifications queue must use the application database connection.');
        }
    }

    public static function enqueue(self $job): void
    {
        // Jobs and checkpoints commit (or roll back) in the same database transaction.
        Queue::connection('database')->push($job, '', self::QUEUE);
    }

    public function handle(WritePortalNotificationBatch $batch): void
    {
        $batch->writeBatch($this);
    }
}
