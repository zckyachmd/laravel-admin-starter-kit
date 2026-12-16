<?php

namespace App\Http\Middleware;

use App\Platform\Auth\RememberedSession;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ApplySessionCookieLifetime
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! $request->hasSession()
            || (RememberedSession::available()
                && $request->session()->get(RememberedSession::SESSION_KEY) === true)) {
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
