<?php

namespace App\Http\Controllers\Account;

use App\Actions\Account\ManageSessions;
use App\Http\Controllers\Controller;
use App\Http\Requests\Account\RevokeAccountSessionRequest;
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
