<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Middleware\RequireRecoveryContext;
use App\Platform\Auth\PasskeySignInContext;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Auth\RememberedSession;
use App\Platform\PortalPaths;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadAuthCapabilities
{
    public function __invoke(Request $request): JsonResponse
    {
        $recovery = RequireRecoveryContext::availableFor($request)
            ? (RecoveryAvailability::preview() ? 'preview' : 'email')
            : 'off';

        $realtime = ReverbTransport::capability($request);

        return response()->json(['data' => [
            'portal_prefix' => PortalPaths::prefix(),
            'password_recovery' => $recovery,
            'passkey_sign_in' => PasskeySignInContext::available($request),
            'remember_session' => RememberedSession::available(),
            ...($realtime !== null ? ['realtime' => $realtime] : []),
        ]]);
    }
}
