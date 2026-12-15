<?php

namespace App\Http\Middleware;

use App\Platform\Auth\PortalSessionPersistence;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ApplyPortalSessionCookiePolicy
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! $request->hasSession()
            || (PortalSessionPersistence::available()
                && $request->session()->get(PortalSessionPersistence::SESSION_KEY) === true)) {
            return $response;
        }

        // Keep Laravel's cookie and flags, changing only its lifetime after the session middleware writes it.
        foreach ($response->headers->getCookies() as $cookie) {
            if ($cookie->getName() === $request->session()->getName() && ! $cookie->isCleared()) {
                $response->headers->setCookie($cookie->withExpires(0));
            }
        }

        return $response;
    }
}
