<?php

namespace App\Http\Middleware;

use App\Auth\TotpContext;
use App\Models\User;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RememberPendingTotp
{
    public function handle(Request $request, Closure $next): Response
    {
        TotpContext::clear($request);
        $response = $next($request);
        $id = $request->session()->get('login.id');

        if ($id !== null) {
            $user = User::query()->find($id);
            if ($user === null || ! $user->is_admin || $user->is_disabled || ! $user->hasEnabledTwoFactorAuthentication()) {
                TotpContext::clear($request);
                abort(403, __('auth.failed'));
            }

            $request->session()->regenerate(true);
            $request->session()->put('auth.totp', [
                'expires_at' => now()->timestamp + TotpContext::LIFETIME,
                'fingerprint' => TotpContext::fingerprint($user),
            ]);

            if ($response instanceof JsonResponse && TotpContext::canPreviewBackupCodes($request) && $user->recoveryCodes() !== []) {
                $response->setData(['two_factor' => true, 'recovery_code_available' => true]);
            }
        }

        return $response;
    }
}
