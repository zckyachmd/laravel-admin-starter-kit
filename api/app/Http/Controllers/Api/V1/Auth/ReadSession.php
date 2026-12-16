<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\SessionRealtime;
use App\Platform\Auth\TotpContext;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReadSession extends Controller
{
    public function __invoke(Request $request, GetAccountPreferences $preferences, TeamWorkspaceAccess $permissions): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $data = $user->only(['id', 'name', 'email']);
        if (RealtimeInbox::capability($request) !== null) {
            $data['realtime_session_channel'] = 'private-'.SessionRealtime::channel($request->session()->getId());
        }
        if ($user->avatar_key !== null && $user->can(PermissionCatalog::MANAGE_OWN_ACCOUNT)) {
            $data['has_avatar'] = true;
        }
        if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true) {
            $teams = $permissions->choices($user);
            $instance = $user->can('access-admin');
            abort_if($teams === [] && ! $instance, 403);
            $preferred = $request->session()->get('active_team_id');
            $memberDefault = collect($teams)->first(static fn (array $team): bool => ! isset($team['read_only']));
            // Instance actors open Application unless their exact saved team is still available.
            $active = collect($teams)->firstWhere('id', '===', $preferred) ?? ($instance ? null : $memberDefault);
            $data['teams'] = $teams;
            $data['can_use_instance'] = $instance;
            $data['active_team_id'] = $active['id'] ?? null;
            if ($active !== null) {
                $data['active_team_name'] = $active['name'];
                $data['active_team_read_only'] = $active['read_only'] ?? false;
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
