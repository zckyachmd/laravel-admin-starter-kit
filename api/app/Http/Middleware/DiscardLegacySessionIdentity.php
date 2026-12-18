<?php

namespace App\Http\Middleware;

use App\Support\PublicIds;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

final class DiscardLegacySessionIdentity
{
    public function handle(Request $request, Closure $next): Response
    {
        $session = $request->session();
        $storedId = $session->get(Auth::guard('web')->getName());

        // The database session handler reads the raw guard ID even when the provider rejects it.
        if ($storedId !== null && (! is_string($storedId) || ! PublicIds::valid($storedId))) {
            $session->invalidate();
            $session->regenerateToken();
        }

        return $next($request);
    }
}
