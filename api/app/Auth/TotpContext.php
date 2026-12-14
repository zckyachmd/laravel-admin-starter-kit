<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Http\Request;

final class TotpContext
{
    public const LIFETIME = 180;

    public static function enrollmentEnabled(): bool
    {
        return app()->environment('local', 'testing') && config('auth.local_totp') === true;
    }

    public static function clear(Request $request): void
    {
        $request->session()->forget(['auth.totp', 'login.id', 'login.remember']);
    }

    public static function fingerprint(User $user): string
    {
        return hash_hmac('sha256', json_encode([
            $user->getAuthIdentifier(),
            $user->getAuthPassword(),
            $user->two_factor_secret,
            $user->two_factor_confirmed_at,
        ], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }
}
