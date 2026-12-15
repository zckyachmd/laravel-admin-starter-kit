<?php

namespace App\Listeners;

use App\Events\PortalNotificationCreated;
use App\Jobs\SendPortalWebPush;
use App\Platform\Push\WebPushConfiguration;
use Illuminate\Support\Facades\Log;
use Throwable;

final class QueuePortalWebPush
{
    public function handle(PortalNotificationCreated $event): void
    {
        if ($event->type === 'portal_access_request_submitted' && WebPushConfiguration::vapid() !== null) {
            try {
                SendPortalWebPush::dispatch($event->recipientId, now()->timestamp);
            } catch (Throwable) {
                // The inbox row already committed. Do not fail the public request or expose queue internals.
                Log::warning('The Portal push job could not be queued.');
            }
        }
    }
}
