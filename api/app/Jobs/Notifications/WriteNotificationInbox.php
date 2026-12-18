<?php

namespace App\Jobs\Notifications;

use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\WriteNotificationBatch;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use RuntimeException;

final class WriteNotificationInbox implements ShouldQueue
{
    use Queueable;

    public const string QUEUE = 'notifications';

    public const int TIMEOUT = 30;

    public int $timeout = self::TIMEOUT;

    public int $tries = 3;

    public function __construct(
        public readonly string $dispatchId,
        public readonly NotificationType $type,
        public readonly NotificationAudience $audience,
        public readonly bool $webPush,
        public readonly ?string $cursor = null,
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
        if ((int) config('queue.connections.database.retry_after') <= self::TIMEOUT) {
            throw new RuntimeException('The notifications queue retry interval must exceed the job timeout.');
        }
    }

    public static function enqueue(self $job): void
    {
        // Jobs and checkpoints commit (or roll back) in the same database transaction.
        Queue::connection('database')->push($job, '', self::QUEUE);
    }

    public function handle(WriteNotificationBatch $batch): void
    {
        $batch->writeBatch($this);
    }
}
