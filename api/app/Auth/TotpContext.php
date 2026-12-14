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

    public static function backupCodesEnabled(): bool
    {
        return app()->environment('local', 'testing') && config('auth.local_totp_recovery_codes') === true;
    }

    public static function requireBackupCodePreview(Request $request): void
    {
        $origin = config('app.url');
        abort_unless(self::backupCodesEnabled()
            && config('app.debug') === false
            && is_string($origin)
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && $request->getSchemeAndHttpHost() === $origin
            && in_array($request->ip(), ['127.0.0.1', '::1'], true), 404);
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
