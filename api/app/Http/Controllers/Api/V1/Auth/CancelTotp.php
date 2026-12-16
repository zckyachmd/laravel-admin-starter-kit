<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Platform\Auth\TotpContext;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class CancelTotp
{
    public function __invoke(Request $request): Response
    {
        // Idempotent for the current session, including an already expired challenge.
        TotpContext::clear($request);

        return response()->noContent();
    }
}
