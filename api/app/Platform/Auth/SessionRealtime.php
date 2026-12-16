<?php

namespace App\Platform\Auth;

final class SessionRealtime
{
    public const string EVENT = 'session.revoked';

    public static function channel(string $sessionId): string
    {
        return 'auth.session.'.hash_hmac('sha256', 'session-realtime:'.$sessionId, (string) config('app.key'));
    }
}
