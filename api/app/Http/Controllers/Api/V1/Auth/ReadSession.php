<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\TotpContext;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReadSession extends Controller
{
    public function __invoke(Request $request, GetAccountPreferences $preferences): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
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

        $payload = ['data' => $data];
        if ($request->header('Prefer') === 'include-account-preferences'
            && $user->can(PermissionCatalog::MANAGE_OWN_ACCOUNT)) {
            try {
                $payload['meta'] = ['account_preferences' => $preferences($user)];
            } catch (QueryException $error) {
                // Do not turn a preference-read failure into a session failure.
                TraceApiRequest::logFailure($request, 200, $error);
            }
        }

        return response()->json($payload);
    }
}
