<?php

namespace App\Http\Middleware;

use App\Platform\Auth\TotpContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ReportPendingTotp
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user('web') === null && ($account = TotpContext::pendingAccount($request)) !== null) {
            return response()->json([
                'two_factor' => true,
                'recovery_code_available' => TotpContext::canRedeemBackupCode($request) && $account->recoveryCodes() !== [],
            ], 401);
        }

        return $next($request);
    }
}
