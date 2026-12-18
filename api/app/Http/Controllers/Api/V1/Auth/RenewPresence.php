<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Jobs\Users\BroadcastDirectoryPresenceChanged;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Realtime\DirectoryPresence;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

final class RenewPresence
{
    public function __invoke(Request $request, DirectoryPresence $presence, TeamWorkspaceAccess $workspaces): Response
    {
        abort_unless(DirectoryPresence::available($request), 404);
        $actor = $request->user();
        abort_if($request->session()->has('login.id') || $actor->is_disabled || $actor->requires_setup, 403);
        abort_unless($actor->can('access-admin') || (config('permission.teams') === true
            && config('auth.access.team_workspace_enabled') === true && $workspaces->current($actor, null) !== null), 403);
        $data = $request->validate(['tab_id' => ['required', 'uuid'], 'active' => ['required', 'boolean:strict']]);
        $observedAt = $presence->renew($actor->id, $request->session()->getId(), strtolower($data['tab_id']), $data['active']);
        if ($observedAt !== null) {
            $presence->recordLastSeen($actor->id, $observedAt);
        }

        // Read at the end of the window so a later heartbeat cannot be lost behind an earlier one.
        $dueAt = (intdiv(now()->timestamp, 10) + 1) * 10;
        $signal = 'directory-presence:signal:'.$dueAt;
        if (Cache::add($signal, true, 20)) {
            try {
                BroadcastDirectoryPresenceChanged::dispatch($dueAt)->delay(Carbon::createFromTimestampUTC($dueAt));
            } catch (\Exception $exception) {
                Cache::forget($signal);
                report($exception);
            }
        }

        return response()->noContent();
    }
}
