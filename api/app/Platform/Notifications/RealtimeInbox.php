<?php

namespace App\Platform\Notifications;

final class RealtimeInbox
{
    public const string EVENT = 'inbox.changed';

    public static function channel(string $recipient, ?string $teamId = null): string
    {
        return 'portal.inbox.'.$recipient.($teamId === null ? '' : '.team.'.$teamId);
    }
}
