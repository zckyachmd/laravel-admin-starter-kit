<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Middleware\RequireInvitationContext;
use App\Http\Middleware\RequireRecoveryContext;
use App\Platform\Auth\PasskeySignInContext;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Auth\RememberedSession;
use App\Platform\Notifications\RealtimeInbox;
use App\Platform\PortalPaths;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadAuthCapabilities
{
    public function __invoke(Request $request): JsonResponse
    {
        $recovery = RequireRecoveryContext::availableFor($request)
            ? (RecoveryAvailability::preview() ? 'preview' : 'email')
            : 'off';

        $realtime = RealtimeInbox::capability($request);

        return response()->json(['data' => [
            'portal_prefix' => PortalPaths::prefix(),
            'password_recovery' => $recovery,
            'passkey_sign_in' => PasskeySignInContext::available($request),
            'member_invitation' => RequireInvitationContext::availableFor($request),
            'remember_session' => RememberedSession::available(),
            ...($realtime !== null ? ['inbox_realtime' => $realtime] : []),
        ]]);
    }
}
