<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManageSessions;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\RevokeAccountSessionRequest;
use Illuminate\Http\Response;

class RevokeAccountSession extends Controller
{
    public function __invoke(RevokeAccountSessionRequest $request, ManageSessions $sessions): Response
    {
        $sessions->revoke(
            (string) $request->user('web')->getAuthIdentifier(),
            $request->session()->getId(),
            $request->validated('selector.session_token'),
        );

        return response()->noContent();
    }
}
