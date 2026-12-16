<?php

namespace App\Jobs\Auth;

use App\Platform\Auth\SessionRealtime;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class BroadcastSessionRevoked implements ShouldQueue
{
    use Queueable;

    public int $timeout = 10;

    public int $tries = 3;

    public function __construct(public readonly string $channel)
    {
        $this->onQueue('portal-realtime');
    }

    public function handle(BroadcastManager $broadcast): void
    {
        if (RealtimeInbox::enabled()) {
            $broadcast->connection('reverb')->broadcast([new PrivateChannel($this->channel)], SessionRealtime::EVENT);
        }
    }
}
