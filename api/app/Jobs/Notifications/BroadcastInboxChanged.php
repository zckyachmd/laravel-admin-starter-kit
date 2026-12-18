<?php

namespace App\Jobs\Notifications;

use App\Models\Team;
use App\Models\User;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\RealtimeInbox;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Throwable;

final class BroadcastInboxChanged implements ShouldQueue
{
    use Queueable;

    public int $timeout = 10;

    public int $tries = 1;

    private ?string $teamId = null;

    public function __construct(public readonly string $recipientId, public readonly int $queuedAt, ?string $teamId = null)
    {
        $this->teamId = $teamId;
        $this->onQueue('portal-realtime');
    }

    public function handle(BroadcastManager $broadcast): void
    {
        if (! ReverbTransport::enabled() || now()->timestamp - $this->queuedAt > 60) {
            return;
        }

        $recipient = User::query()->find($this->recipientId);
        if ($recipient === null || InboxScope::readableTypes($recipient, $this->teamId) === []) {
            return;
        }

        if ($this->teamId !== null && ! Team::query()->active()->whereKey($this->teamId)->exists()) {
            return;
        }

        try {
            ReverbTransport::publishPrivate(
                $broadcast, RealtimeInbox::channel($recipient->id, $this->teamId), RealtimeInbox::EVENT,
            );
        } catch (Throwable) {
            Log::warning('The Portal realtime inbox signal could not be delivered.');
        }
    }
}
