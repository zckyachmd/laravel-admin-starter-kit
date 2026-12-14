<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class IdentityResponse
{
    public function handle(Request $request, Closure $next): Response
    {
        $request->headers->set('Accept', 'application/json');

        if (in_array($request->header('Sec-Fetch-Site'), ['same-site', 'cross-site'], true)) {
            abort(403, __('auth.origin'));
        }

        if ($request->routeIs('api.v1.identity.login')) {
            abort_if($request->user() !== null, 409, __('auth.session_active'));

            $request->merge(['remember' => false]);

            if (is_string($password = $request->input('password'))
                && (strlen($password) > 72 || str_contains($password, "\0"))) {
                throw ValidationException::withMessages(['email' => [__('auth.failed')]]);
            }
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
