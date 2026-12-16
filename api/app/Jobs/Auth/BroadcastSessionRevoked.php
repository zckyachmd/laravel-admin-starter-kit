<?php

namespace App\Jobs\Auth;

use App\Platform\Auth\SessionRealtime;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Broadcasting\BroadcastManager;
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
        if (ReverbTransport::enabled()) {
            ReverbTransport::publishPrivate($broadcast, $this->channel, SessionRealtime::EVENT);
        }
    }
}
