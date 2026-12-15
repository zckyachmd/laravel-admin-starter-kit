<?php

namespace App\Jobs;

use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\PortalNotificationType;
use App\Platform\Notifications\SendPortalNotification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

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

    public function handle(SendPortalNotification $sender): void
    {
        $sender->writeBatch($this);
    }
}
