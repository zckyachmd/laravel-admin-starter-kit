<?php

namespace App\Events;

use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

final class NotificationCreated implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(
        public readonly string $notificationId,
        public readonly string $recipientId,
        public readonly string $type,
        public readonly bool $webPush = true,
        public readonly ?string $teamId = null,
    ) {}
}
