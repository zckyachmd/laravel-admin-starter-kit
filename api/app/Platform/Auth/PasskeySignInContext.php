<?php

namespace App\Platform\Auth;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Gate;
use JsonException;
use Laravel\Fortify\Fortify;

final class PasskeySignInContext
{
    public const SESSION = 'auth.passkey_sign_in';

    public static function eligible(User $user): bool
    {
        if ($user->is_disabled || $user->requires_setup || ! Gate::forUser($user)->allows('access-admin')) {
            return false;
        }

        $secret = $user->two_factor_secret;
        $codes = $user->two_factor_recovery_codes;
        $confirmed = $user->two_factor_confirmed_at;

        return ($secret === null && $confirmed === null && $codes === null)
            || (is_string($secret) && $secret !== '' && $confirmed !== null && is_string($codes) && $codes !== '');
    }

    public static function canStartSession(User $user): bool
    {
        if (! self::eligible($user)) {
            return false;
        }

        $secret = $user->two_factor_secret;
        $codes = $user->two_factor_recovery_codes;
        if ($secret === null || $codes === null) {
            return $secret === null && $codes === null;
        }

        // Reject malformed enrollment before issuing a session, not on every request.
        try {
            $encrypter = Fortify::currentEncrypter();
            $secret = $encrypter->decrypt($secret);
            $codes = json_decode($encrypter->decrypt($codes), flags: JSON_THROW_ON_ERROR);
        } catch (DecryptException|JsonException|\TypeError) {
            return false;
        }

        return is_string($secret) && preg_match('/\A[A-Z2-7]{16,128}={0,6}\z/', $secret) === 1
            && is_array($codes) && array_is_list($codes)
            && array_all($codes, static fn (mixed $code): bool => is_string($code) && $code !== '');
    }

    public static function fingerprint(User $user): string
    {
        return TotpContext::fingerprint($user);
    }
}
