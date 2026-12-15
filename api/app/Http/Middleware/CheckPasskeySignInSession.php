<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Platform\Auth\PasskeySignInContext;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

final class CheckPasskeySignInSession
{
    public function handle(Request $request, Closure $next): Response
    {
        $binding = $request->session()->get(PasskeySignInContext::SESSION);
        if ($binding === null) {
            return $next($request);
        }

        $user = $request->user('web');
        if (is_array($binding) && is_string($binding['credential_id'] ?? null)
            && is_string($binding['fingerprint'] ?? null) && $user instanceof User
            && PasskeySignInContext::available($request) && PasskeySignInContext::eligible($user)
            && hash_equals(PasskeySignInContext::fingerprint($user), $binding['fingerprint'])
            && $user->passkeys()->whereKey($binding['credential_id'])->exists()) {
            return $next($request);
        }

        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        $response = $request->is('api/*') || $request->expectsJson()
            ? response()->json(['message' => __('Unauthenticated.')], 401)
            : redirect()->route('portal.login', $request->query('lang') === 'id' ? ['lang' => 'id'] : []);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
