<?php

namespace App\Listeners\Notifications;

use App\Events\NotificationCreated;
use App\Jobs\Notifications\SendWebPush;
use App\Platform\Notifications\NotificationType;
use App\Platform\WebPush\WebPushConfiguration;
use Illuminate\Support\Facades\Log;
use Throwable;

final class QueueWebPush
{
    public function handle(NotificationCreated $event): void
    {
        $type = NotificationType::tryFrom($event->type);
        if ($event->webPush && $type !== null && WebPushConfiguration::vapid() !== null) {
            try {
                SendWebPush::dispatch($event->recipientId, now()->timestamp, $type, $event->teamId);
            } catch (Throwable) {
                // The inbox row already committed. Do not fail the public request or expose queue internals.
                Log::warning('portal.web_push.queue_unavailable');
            }
        }
    }
}
