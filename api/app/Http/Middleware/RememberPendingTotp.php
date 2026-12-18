<?php

namespace App\Http\Middleware;

use App\Listeners\Auth\BindVerifiedTotpChallenge;
use App\Models\User;
use App\Platform\Auth\RememberedSession;
use App\Platform\Auth\TotpContext;
use App\Support\PublicIds;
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
        $remember = $request->attributes->get(RememberedSession::SESSION_KEY) === true;

        if ($id !== null) {
            $user = is_string($id) && PublicIds::valid($id) ? User::query()->find($id) : null;
            $verified = $request->attributes->get(BindVerifiedTotpChallenge::FINGERPRINT_ATTRIBUTE);

            if (! is_string($verified) || $user === null
                || ! TotpContext::canVerify($user)
                || ! hash_equals($verified, TotpContext::fingerprint($user))) {
                TotpContext::clear($request);
                abort(403, __('auth.failed'));
            }

            $request->session()->regenerate(true);
            $request->session()->put('auth.totp', [
                'expires_at' => now()->timestamp + TotpContext::LIFETIME,
                'fingerprint' => $verified,
                'remember_session' => $remember,
            ]);

            if ($response instanceof JsonResponse && TotpContext::canRedeemBackupCode($request) && $user->recoveryCodes() !== []) {
                $response->setData(['two_factor' => true, 'recovery_code_available' => true]);
            }
        } elseif ($request->user() !== null) {
            RememberedSession::commit($request, $remember);
        }

        return $response;
    }
}
