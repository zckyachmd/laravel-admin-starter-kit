<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\TotpContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReadSession extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $user->only(['id', 'name', 'email']);
        if (config('permission.teams') === true) {
            $teamName = DB::table('portal_teams')
                ->join('portal_team_memberships', 'portal_team_memberships.portal_team_id', '=', 'portal_teams.id')
                ->where('portal_teams.slug', 'default')
                ->where('portal_team_memberships.user_id', $user->getKey())
                ->value('portal_teams.name');

            if (is_string($teamName) && $teamName !== '') {
                $data['active_team_name'] = $teamName;
            }
        }

        if ($user->username !== null) {
            $data['username'] = $user->username;
        }
        if (TotpContext::canEnroll($request)) {
            $data['totp_enrollment'] = $user->hasEnabledTwoFactorAuthentication() ? 'enrolled' : (
                $user->two_factor_secret === null ? 'available' : 'unavailable'
            );
        }

        if (TotpContext::canUseBackupCodes($request) && $user->hasEnabledTwoFactorAuthentication()) {
            $data['totp_backup_codes'] = true;
        }

        if (PasskeyContext::available($request)) {
            $data['passkeys_available'] = true;
        }

        return response()->json(['data' => $data]);
    }
}
