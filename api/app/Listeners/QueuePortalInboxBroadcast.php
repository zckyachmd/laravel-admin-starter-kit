<?php

namespace App\Listeners;

use App\Events\PortalNotificationCreated;
use App\Jobs\BroadcastPortalInboxChanged;
use App\Platform\Notifications\PortalNotificationType;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Support\Facades\Log;
use Throwable;

final class QueuePortalInboxBroadcast
{
    public function handle(PortalNotificationCreated $event): void
    {
        if (PortalNotificationType::tryFrom($event->type) === null || ! RealtimeInbox::enabled()) {
            return;
        }

        try {
            BroadcastPortalInboxChanged::dispatch($event->recipientId, now()->timestamp);
        } catch (Throwable) {
            // The notification is already durable. A delivery hint is not the inbox.
            Log::warning('The Portal realtime inbox signal could not be queued.');
        }
    }
}
