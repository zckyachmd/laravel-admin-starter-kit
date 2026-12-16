<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ApplySessionApiPolicy
{
    public function handle(Request $request, Closure $next): Response
    {
        $request->headers->set('Accept', 'application/json');

        if (in_array($request->header('Sec-Fetch-Site'), ['same-site', 'cross-site'], true)) {
            abort(403, __('auth.origin'));
        }

        return self::protectResponse($request, $next($request));
    }

    public static function protectResponse(Request $request, Response $response): Response
    {
        $response->headers->set('Cache-Control', 'private, no-store');

        if ($request->routeIs('api.v1.auth.recovery.*', 'api.v1.auth.registration.*', 'api.v1.auth.register', 'api.v1.auth.team-invitations.*', 'api.v1.teams.users.invitations.store', 'api.v1.team-administration.invitations.store')) {
            $response->headers->set('Referrer-Policy', 'no-referrer');
        }

        return $response;
    }
}
