<?php

namespace App\Platform\Auth;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

final class PasskeySignInContext
{
    public const SESSION = 'auth.passkey_sign_in';

    public static function enabled(): bool
    {
        return config('auth.passkeys.sign_in') === true && PasskeyContext::enabled();
    }

    public static function available(Request $request): bool
    {
        return self::enabled() && PasskeyContext::available($request);
    }

    public static function eligible(User $user): bool
    {
        return Gate::forUser($user)->allows('access-admin') && $user->requires_setup === false
            && $user->two_factor_secret === null && $user->two_factor_confirmed_at === null
            && $user->two_factor_recovery_codes === null;
    }

    public static function fingerprint(User $user): string
    {
        return hash_hmac('sha256', $user->getKey().':'.$user->getAuthPassword(), (string) config('app.key'));
    }
}
