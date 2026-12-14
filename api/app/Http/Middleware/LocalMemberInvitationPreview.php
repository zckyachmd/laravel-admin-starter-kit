<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class LocalMemberInvitationPreview
{
    public static function enabled(): bool
    {
        return config('member-invitations.local_preview') === true && app()->environment('local', 'testing');
    }

    public static function availableFor(Request $request): bool
    {
        $origin = config('app.url');

        return self::enabled()
            && config('app.debug') === false
            && is_string($origin)
            && preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && $request->getSchemeAndHttpHost() === $origin
            && in_array($request->ip(), ['127.0.0.1', '::1'], true);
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
