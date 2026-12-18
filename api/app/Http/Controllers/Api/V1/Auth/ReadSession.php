<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamSelectionCookie;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Auth\Access\WorkspaceNavigation;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\SessionRealtime;
use App\Platform\Auth\TotpContext;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReadSession extends Controller
{
    public function __invoke(Request $request, GetAccountPreferences $preferences, TeamWorkspaceAccess $permissions, WorkspaceNavigation $navigation): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $teamWorkspace = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
        $access = ! $teamWorkspace && ! $user->can('access-admin')
            ? null : $permissions->current($user, TeamSelectionCookie::read($request, $user));
        if ($access === null) {
            // A denied but authenticated tab can bind logout without receiving the workspace identity.
            return response()->json(['account_id' => $user->public_id], 403);
        }
        $data = ['id' => $user->public_id] + $user->only(['name', 'email']);
        if (ReverbTransport::capability($request) !== null) {
            $data['realtime_session_channel'] = 'private-'.SessionRealtime::channel($request->session()->getId());
        }
        if ($user->avatar_key !== null && $user->can(PermissionCatalog::MANAGE_OWN_ACCOUNT)) {
            $data['has_avatar'] = true;
        }
        $data += $access;
        $snapshot = $navigation->for($user, $data['active_team_id'] ?? null, ($data['active_team_read_only'] ?? false) === true);
        if (isset($access['teams'])) {
            $data['teams'] = array_map(static fn (array $entry): array => ['id' => $entry['public_id'], 'name' => $entry['name']]
                + (isset($entry['read_only']) ? ['read_only' => true] : []), $access['teams']);
            $data['active_team_id'] = collect($access['teams'])->firstWhere('id', '===', $access['active_team_id'])['public_id'] ?? null;
        }
        if ($snapshot !== null) {
            $data['navigation'] = $snapshot;
        }

        if ($user->username !== null) {
            $data['username'] = $user->username;
        }
        if (TotpContext::canEnroll($request)) {
            $enrolled = $user->hasEnabledTwoFactorAuthentication();
            $data['totp_enrollment'] = $enrolled ? 'enrolled' : (
                $user->two_factor_secret === null ? 'available' : 'unavailable'
            );
            if ($enrolled) {
                $data['totp_backup_codes'] = true;
            }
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
