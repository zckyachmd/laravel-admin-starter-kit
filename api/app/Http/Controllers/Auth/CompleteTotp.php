<?php

namespace App\Http\Controllers\Auth;

use App\Auth\TotpContext;
use App\Http\Requests\Auth\CompleteTotpRequest;
use Laravel\Fortify\Contracts\TwoFactorLoginResponse;
use Laravel\Fortify\Http\Controllers\TwoFactorAuthenticatedSessionController;

final class CompleteTotp
{
    public function __invoke(CompleteTotpRequest $request, TwoFactorAuthenticatedSessionController $fortify): TwoFactorLoginResponse
    {
        $response = $fortify->store($request);
        TotpContext::clear($request);

        return $response;
    }
}
