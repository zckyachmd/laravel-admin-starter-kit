<?php

namespace App\Jobs\Notifications;

use App\Models\User;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Throwable;

final class BroadcastInboxChanged implements ShouldQueue
{
    use Queueable;

    public int $timeout = 10;

    public int $tries = 1;

    private ?int $teamId = null;

    public function __construct(public readonly int $recipientId, public readonly int $queuedAt, ?int $teamId = null)
    {
        $this->teamId = $teamId;
        $this->onQueue('portal-realtime');
    }

    public function handle(BroadcastManager $broadcast): void
    {
        if (! RealtimeInbox::enabled() || now()->timestamp - $this->queuedAt > 60) {
            return;
        }

        $recipient = User::query()->find($this->recipientId);
        if ($recipient === null || ! InboxScope::allows($recipient, $this->teamId, NotificationType::AccessRequestSubmitted)) {
            return;
        }

        try {
            $broadcast->connection('reverb')->broadcast(
                [new PrivateChannel(RealtimeInbox::channel($this->recipientId, $this->teamId))], RealtimeInbox::EVENT,
            );
        } catch (Throwable) {
            Log::warning('The Portal realtime inbox signal could not be delivered.');
        }
    }
}
