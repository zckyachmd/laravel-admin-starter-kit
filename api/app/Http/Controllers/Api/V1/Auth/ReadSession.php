<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\TotpContext;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReadSession extends Controller
{
    public function __invoke(Request $request, GetAccountPreferences $preferences, TeamPermissions $permissions): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $data = $user->only(['id', 'name', 'email']);
        if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true) {
            $teams = $permissions->eligibleTeams($user);
            abort_if($teams === [] && ! $user->can('access-admin'), 403);
            $preferred = $request->session()->get('active_team_id');
            $active = collect($teams)->firstWhere('id', '===', $preferred) ?? ($teams[0] ?? null);
            $data['teams'] = $teams;
            $data['active_team_id'] = $active['id'] ?? null;
            if ($active !== null) {
                $data['active_team_name'] = $active['name'];
            }
        } elseif (config('permission.teams') === true) {
            $teamName = DB::table('teams')
                ->join('team_memberships', 'team_memberships.team_id', '=', 'teams.id')
                ->where('teams.slug', 'default')
                ->where('team_memberships.user_id', $user->getKey())
                ->value('teams.name');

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
