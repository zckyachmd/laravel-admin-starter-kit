<?php

namespace App\Listeners;

use App\Events\PortalNotificationCreated;
use App\Jobs\SendPortalWebPush;
use App\Platform\Notifications\PortalNotificationType;
use App\Platform\Push\WebPushConfiguration;
use Illuminate\Support\Facades\Log;
use Throwable;

final class QueuePortalWebPush
{
    public function handle(PortalNotificationCreated $event): void
    {
        $type = PortalNotificationType::tryFrom($event->type);
        if ($event->webPush && $type !== null && WebPushConfiguration::vapid() !== null) {
            try {
                SendPortalWebPush::dispatch($event->recipientId, now()->timestamp, $type);
            } catch (Throwable) {
                // The inbox row already committed. Do not fail the public request or expose queue internals.
                Log::warning('portal.web_push.queue_unavailable');
            }
        }
    }
}
