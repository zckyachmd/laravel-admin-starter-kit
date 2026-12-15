<?php

namespace App\Platform\Auth;

use Illuminate\Http\Request;

final class PortalSessionPersistence
{
    public const SESSION_KEY = 'auth.remember_session';

    public static function available(): bool
    {
        return config('session.driver') === 'database' && config('session.expire_on_close') === false;
    }

    public static function commit(Request $request, bool $remember): void
    {
        $request->session()->put(self::SESSION_KEY, $remember && self::available());
    }
}
