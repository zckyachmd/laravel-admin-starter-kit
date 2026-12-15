<?php

namespace App\Http\Middleware;

use App\Settings\SettingsCatalog;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireInvitationContext
{
    public static function preview(): bool
    {
        return config('portal.invitation_local_preview') === true && app()->environment('local', 'testing');
    }

    public static function enabled(): bool
    {
        return self::preview()
            || (config('portal.member_invitations_allowed') === true && self::canonicalHttpsOrigin());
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

    public static function issuingEnabled(): bool
    {
        return self::enabled() && SettingsCatalog::values()['member_invitations'];
    }

    public static function deliveryMailer(): ?string
    {
        $name = config('portal.invitation_mailer');
        if (! is_string($name) || $name === '' || str_contains($name, '.')) {
            return null;
        }

        return in_array(config('mail.mailers.'.$name.'.transport'), ['smtp', 'ses', 'ses-v2', 'postmark', 'mailgun', 'resend'], true)
            ? $name
            : null;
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

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(self::availableFor($request), 404);

        if ($request->isMethod('POST')) {
            abort_unless($request->header('Origin') === config('app.url'), 403);
            abort_unless($request->isJson(), 422);
            if ($request->routeIs('api.v1.auth.invitations.accept')) {
                abort_if($request->user() !== null, 409, __('auth.session_active'));
            }
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'private, no-store');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
