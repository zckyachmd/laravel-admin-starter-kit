<?php

namespace App\Jobs\Users;

use App\Platform\Realtime\DirectoryPresence;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class BroadcastDirectoryPresenceChanged implements ShouldQueue
{
    use Queueable;

    public int $timeout = 10;

    public int $tries = 1;

    public function __construct(public readonly int $dueAt, public readonly ?string $teamId = null)
    {
        $this->onQueue('portal-realtime');
    }

    public function handle(BroadcastManager $broadcast): void
    {
        if (config('realtime.directory_presence') === true && now()->timestamp <= $this->dueAt + 30
            && ReverbTransport::enabled()) {
            ReverbTransport::publishPrivate($broadcast, isset($this->teamId) ? DirectoryPresence::teamChannel($this->teamId) : DirectoryPresence::CHANNEL, DirectoryPresence::EVENT);
        }
    }
}
