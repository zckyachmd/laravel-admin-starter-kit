<?php

namespace App\Http\Middleware;

use App\Auth\LocalTotp;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RememberPendingTotp
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! LocalTotp::enabled()) {
            return $next($request);
        }

        LocalTotp::clear($request);
        $response = $next($request);
        $id = $request->session()->get('login.id');

        if ($id !== null) {
            $user = User::query()->find($id);
            if ($user === null || ! $user->is_admin || $user->is_disabled || ! $user->hasEnabledTwoFactorAuthentication()) {
                LocalTotp::clear($request);
                abort(403, __('auth.failed'));
            }

            $request->session()->regenerate(true);
            $request->session()->put('auth.totp', [
                'expires_at' => now()->timestamp + LocalTotp::LIFETIME,
                'fingerprint' => LocalTotp::fingerprint($user),
            ]);
        }

        return $response;
    }
}
