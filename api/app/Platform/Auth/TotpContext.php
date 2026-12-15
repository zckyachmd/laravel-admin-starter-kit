<?php

namespace App\Platform\Auth;

use App\Models\User;
use Illuminate\Http\Request;

final class TotpContext
{
    public const LIFETIME = 180;

    public static function enrollmentRoutesConfigured(): bool
    {
        return self::enrollmentEnabled()
            || (config('auth.totp.enrollment') === true && config('auth.totp.backup_codes') === true);
    }

    public static function backupCodeRoutesConfigured(): bool
    {
        return self::backupCodesEnabled() || config('auth.totp.backup_codes') === true;
    }

    public static function enrollmentEnabled(): bool
    {
        return (app()->environment('local', 'testing') && config('auth.totp.local_enrollment') === true)
            || (self::deployment() && config('auth.totp.enrollment') === true && config('auth.totp.backup_codes') === true);
    }

    public static function backupCodesEnabled(): bool
    {
        return (app()->environment('local', 'testing') && config('auth.totp.local_recovery_codes') === true)
            || (self::deployment() && config('auth.totp.backup_codes') === true);
    }

    public static function canEnroll(Request $request): bool
    {
        return self::enrollmentEnabled() && (! self::deployment() || self::allowsDeploymentRequest($request));
    }

    public static function canUseBackupCodes(Request $request): bool
    {
        if (! self::backupCodesEnabled()) {
            return false;
        }

        if (self::deployment()) {
            return self::allowsDeploymentRequest($request);
        }

        $origin = config('app.url');

        return config('app.debug') === false
            && is_string($origin)
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && $request->getSchemeAndHttpHost() === $origin
            && in_array($request->ip(), ['127.0.0.1', '::1'], true);
    }

    private static function deployment(): bool
    {
        return app()->environment('staging', 'production');
    }

    private static function allowsDeploymentRequest(Request $request): bool
    {
        $origin = config('app.url');
        $lockStore = config('session.block_store') ?? config('cache.default');
        $sessionConnection = config('session.connection') ?? config('database.default');

        return config('app.debug') === false
            && is_string(config('app.key')) && config('app.key') !== ''
            && config('session.driver') === 'database'
            && config('session.secure') === true
            && is_string($lockStore) && in_array(config("cache.stores.{$lockStore}.driver"), ['database', 'redis'], true)
            && $sessionConnection === config('database.default')
            && $request->isSecure()
            && is_string($origin) && $request->getSchemeAndHttpHost() === $origin;
    }

    public static function clear(Request $request): void
    {
        $request->session()->forget(['auth.totp', 'login.id', 'login.remember']);
    }

    public static function canVerify(User $user): bool
    {
        // Authenticating an enabled account does not grant it permission to enter the Portal.
        return ! $user->is_disabled && ! $user->requires_setup && $user->hasEnabledTwoFactorAuthentication();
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
