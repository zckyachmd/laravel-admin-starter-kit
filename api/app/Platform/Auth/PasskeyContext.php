<?php

namespace App\Platform\Auth;

use App\Models\User;
use Illuminate\Http\Request;

final class PasskeyContext
{
    public const SECONDS = 60;

    public static function enabled(): bool
    {
        $origin = config('auth.passkeys.origin');
        $rp = config('auth.passkeys.rp_id');
        $secret = config('auth.passkeys.user_handle_secret');

        if (config('auth.passkeys.enabled') !== true || ! is_string($origin) || ! is_string($rp)
            || $origin !== config('app.url')
            || ! is_string($secret) || strlen($secret) < 32 || $secret === config('app.key')) {
            return false;
        }

        $parts = parse_url($origin);
        if (! is_array($parts) || ($parts['host'] ?? null) !== $rp
            || ! filter_var($rp, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) || filter_var($rp, FILTER_VALIDATE_IP)
            || strtolower($rp) !== $rp || isset($parts['user']) || isset($parts['pass'])
            || isset($parts['path']) || isset($parts['query']) || isset($parts['fragment'])) {
            return false;
        }

        $scheme = $parts['scheme'] ?? null;
        if ($scheme !== 'https'
            && ! ($scheme === 'http' && $rp === 'localhost' && app()->environment('local', 'testing'))) {
            return false;
        }

        $port = $parts['port'] ?? null;

        return $port === null || ($port > 0 && $port !== ($scheme === 'https' ? 443 : 80));
    }

    public static function available(Request $request): bool
    {
        if (! self::enabled() || config('app.debug') !== false || config('session.driver') !== 'database'
            || $request->getSchemeAndHttpHost() !== config('auth.passkeys.origin')
            || (str_starts_with($request->getSchemeAndHttpHost(), 'https://') && config('session.secure') !== true)) {
            return false;
        }

        $database = (new User)->getConnection()->getName();
        $store = config('session.block_store') ?? config('cache.default');

        return (config('session.connection') ?? config('database.default')) === $database
            && is_string($store) && in_array(config("cache.stores.{$store}.driver"), ['database', 'redis'], true);
    }

    public static function applyNativeConfiguration(Request $request): void
    {
        abort_unless(self::available($request), 404);

        if ($request->header('Origin') !== null) {
            abort_unless($request->header('Origin') === config('auth.passkeys.origin'), 403);
        }

        config([
            'passkeys.relying_party_id' => config('auth.passkeys.rp_id'),
            'passkeys.allowed_origins' => [config('auth.passkeys.origin')],
            'passkeys.user_handle_secret' => config('auth.passkeys.user_handle_secret'),
            'passkeys.timeout' => self::SECONDS * 1000,
        ]);
    }
}
