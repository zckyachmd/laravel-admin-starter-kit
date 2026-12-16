<?php

namespace App\Http\Middleware;

use App\Platform\Auth\RecoveryAvailability;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireRecoveryContext
{
    public static function availableFor(Request $request): bool
    {
        return $request->isSecure() && $request->getSchemeAndHttpHost() === config('app.url')
            && RecoveryAvailability::enabled();
    }

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(self::availableFor($request), 404);

        if ($request->isMethod('POST')) {
            abort_unless($request->header('Origin') === config('app.url'), 403);
            abort_if($request->user() !== null, 409, __('auth.session_active'));
            abort_unless($request->isJson(), 422);
        }

        return $next($request);
    }
}
