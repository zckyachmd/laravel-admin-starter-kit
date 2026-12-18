<?php

namespace App\Platform\Auth;

use App\Http\Middleware\TrustDevelopmentTls;
use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Http\Request;

final class TotpContext
{
    public const string REPLACEMENT_SESSION_REVISION = 'auth.mfa_revision';

    public const LIFETIME = 180;

    public static function enrollmentRoutesConfigured(): bool
    {
        return config('auth.totp.enabled') === true;
    }

    public static function enrollmentEnabled(): bool
    {
        return self::enrollmentRoutesConfigured() && (app()->environment('local', 'testing') || self::deployment());
    }

    public static function canEnroll(Request $request): bool
    {
        return self::enrollmentEnabled() && self::canRedeemBackupCode($request);
    }

    public static function canRedeemBackupCode(Request $request): bool
    {
        // Existing recovery codes remain valid even when self-service management is off.
        return self::deployment() || $request->attributes->get(TrustDevelopmentTls::class) === true
            ? self::allowsDeploymentRequest($request)
            : (app()->environment('local', 'testing') && self::allowsLocalRequest($request));
    }

    private static function allowsLocalRequest(Request $request): bool
    {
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

    public static function pendingAccount(Request $request): ?User
    {
        $pending = $request->session()->get('auth.totp');
        $id = $request->session()->get('login.id');
        if (! is_string($id) || ! PublicIds::valid($id) || ! is_array($pending) || ! is_int($pending['expires_at'] ?? null)
            || $pending['expires_at'] <= now()->timestamp || ! is_string($pending['fingerprint'] ?? null)) {
            return null;
        }

        $account = User::query()->find($id);

        return $account !== null && self::canVerify($account)
            && hash_equals($pending['fingerprint'], self::fingerprint($account)) ? $account : null;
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
