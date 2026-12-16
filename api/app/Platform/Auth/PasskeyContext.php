<?php

namespace App\Platform\Auth;

use App\Models\User;
use Illuminate\Http\Request;

final class PasskeyContext
{
    public const SECONDS = 60;

    public static function enabled(): bool
    {
        $secret = config('auth.passkeys.user_handle_secret');

        return config('auth.passkeys.enabled') === true
            && self::relyingPartyId() !== null
            && is_string($secret) && strlen($secret) >= 32 && $secret !== config('app.key');
    }

    private static function relyingPartyId(): ?string
    {
        $origin = config('app.url');
        $parts = is_string($origin) ? parse_url($origin) : false;
        $hostname = $parts['host'] ?? null;

        if (! is_string($hostname) || ! filter_var($hostname, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)
            || filter_var($hostname, FILTER_VALIDATE_IP) || strtolower($hostname) !== $hostname
            || isset($parts['user']) || isset($parts['pass']) || isset($parts['path'])
            || isset($parts['query']) || isset($parts['fragment'])) {
            return null;
        }

        $scheme = $parts['scheme'] ?? null;
        if ($scheme !== 'https'
            && ! ($scheme === 'http' && $hostname === 'localhost' && app()->environment('local', 'testing'))) {
            return null;
        }

        $port = $parts['port'] ?? null;
        if ($port !== null && ($port === 0 || $port === ($scheme === 'https' ? 443 : 80))) {
            return null;
        }

        // Require the serialized browser origin, with no credentials, path or redundant port syntax.
        return $origin === $scheme.'://'.$hostname.($port === null ? '' : ':'.$port) ? $hostname : null;
    }

    public static function available(Request $request): bool
    {
        if (! self::enabled() || config('app.debug') !== false || config('session.driver') !== 'database'
            || $request->getSchemeAndHttpHost() !== config('app.url')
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
            abort_unless($request->header('Origin') === config('app.url'), 403);
        }

        config([
            'passkeys.relying_party_id' => self::relyingPartyId(),
            'passkeys.allowed_origins' => [config('app.url')],
            'passkeys.user_handle_secret' => config('auth.passkeys.user_handle_secret'),
            'passkeys.timeout' => self::SECONDS * 1000,
        ]);
    }
}
