<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Requests\V1\Auth\CompleteTotpRequest;
use App\Platform\Auth\RememberedSession;
use App\Platform\Auth\TotpContext;
use Laravel\Fortify\Contracts\TwoFactorLoginResponse;
use Laravel\Fortify\Http\Controllers\TwoFactorAuthenticatedSessionController;

final class CompleteTotp
{
    public function __invoke(CompleteTotpRequest $request, TwoFactorAuthenticatedSessionController $fortify): TwoFactorLoginResponse
    {
        $remember = $request->session()->get('auth.totp.remember_session') === true;
        $revision = $request->challengedUser()->mfa_revision;
        $response = $fortify->store($request);
        $request->session()->put(TotpContext::REPLACEMENT_SESSION_REVISION, $revision);
        RememberedSession::commit($request, $remember);
        TotpContext::clear($request);

        return $response;
    }
}
