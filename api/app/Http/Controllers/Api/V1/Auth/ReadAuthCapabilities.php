<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Middleware\RequireRecoveryContext;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\RememberedSession;
use App\Platform\PortalPaths;
use App\Platform\Realtime\DirectoryPresence;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadAuthCapabilities
{
    public function __invoke(Request $request): JsonResponse
    {
        $recovery = RequireRecoveryContext::availableFor($request) ? 'email' : 'off';

        $realtime = ReverbTransport::capability($request);

        $configuredVersion = config('app.version');
        $version = is_string($configuredVersion) ? trim($configuredVersion) : '';
        $validVersion = strlen($version) <= 48
            && preg_match('/\A(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*)?\z/', $version) === 1;

        $configuredZone = config('app.display_timezone');
        $displayZone = is_string($configuredZone) && in_array($configuredZone, timezone_identifiers_list(\DateTimeZone::ALL_WITH_BC), true)
            ? $configuredZone : 'Asia/Jakarta';

        return response()->json(['data' => [
            'display_timezone' => $displayZone,
            'portal_prefix' => PortalPaths::prefix(),
            'app_name' => config()->string('app.public_name'),
            'password_recovery' => $recovery,
            ...(RegisterAccount::available($request) ? ['registration' => true] : []),
            'passkey_sign_in' => PasskeyContext::available($request),
            'remember_session' => RememberedSession::available(),
            ...($validVersion ? ['app_version' => $version] : []),
            ...(DirectoryPresence::available($request) ? ['directory_presence' => true] : []),
            ...($realtime !== null ? ['realtime' => $realtime] : []),
        ]]);
    }
}
