<?php

namespace App\Listeners\Notifications;

use App\Events\NotificationCreated;
use App\Jobs\Notifications\BroadcastInboxChanged;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Support\Facades\Log;
use Throwable;

final class QueueInboxBroadcast
{
    public function handle(NotificationCreated $event): void
    {
        if (NotificationType::tryFrom($event->type) === null || ! RealtimeInbox::enabled()) {
            return;
        }

        try {
            BroadcastInboxChanged::dispatch($event->recipientId, now()->timestamp, $event->teamId);
        } catch (Throwable) {
            // The notification is already durable. A delivery hint is not the inbox.
            Log::warning('The Portal realtime inbox signal could not be queued.');
        }
    }
}
