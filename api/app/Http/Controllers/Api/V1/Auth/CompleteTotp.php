<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Requests\V1\Auth\CompleteTotpRequest;
use App\Platform\Auth\TotpContext;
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
