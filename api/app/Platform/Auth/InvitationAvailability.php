<?php

namespace App\Platform\Auth;

use Illuminate\Http\Request;

final class InvitationAvailability
{
    public static function preview(): bool
    {
        return config('auth.team_invitations.local_preview') === true && app()->environment('local', 'testing');
    }

    public static function enabled(): bool
    {
        return self::preview()
            || (self::deliveryMailer() !== null && self::canonicalHttpsOrigin());
    }

    public static function availableFor(Request $request): bool
    {
        $origin = config('app.url');
        if (! self::enabled() || config('app.debug') !== false || $request->getSchemeAndHttpHost() !== $origin) {
            return false;
        }

        return ! self::preview() || (
            preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && in_array($request->ip(), ['127.0.0.1', '::1'], true)
        );
    }

    public static function deliveryMailer(): ?string
    {
        return AccountMail::mailer();
    }

    private static function canonicalHttpsOrigin(): bool
    {
        $origin = config('app.url');
        if (! is_string($origin) || filter_var($origin, FILTER_VALIDATE_URL) === false) {
            return false;
        }

        $host = parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);

        // Deployment requires a DNS host; reject URLs with path, query, userinfo, or fragments.
        return is_string($host)
            && str_contains($host, '.')
            && filter_var($host, FILTER_VALIDATE_IP) === false
            && $origin === 'https://'.strtolower($host).($port === null ? '' : ':'.$port);
    }
}
