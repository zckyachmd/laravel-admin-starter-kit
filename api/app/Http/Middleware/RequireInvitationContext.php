<?php

namespace App\Http\Middleware;

use App\Platform\Auth\InvitationAvailability;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireInvitationContext
{
    public static function availableFor(Request $request): bool
    {
        $origin = config('app.url');
        if (! InvitationAvailability::enabled() || config('app.debug') !== false || $request->getSchemeAndHttpHost() !== $origin) {
            return false;
        }

        return ! InvitationAvailability::preview() || (
            preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) === 1
            && in_array($request->ip(), ['127.0.0.1', '::1'], true)
        );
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

        return $next($request);
    }
}
