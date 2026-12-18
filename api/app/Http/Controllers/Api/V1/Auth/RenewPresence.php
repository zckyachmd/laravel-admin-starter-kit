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
        $renewal = $presence->renew($actor->id, $request->session()->getId(), strtolower($data['tab_id']), $data['active']);
        if ($renewal === null) {
            return response()->noContent();
        }

        $now = $renewal['observed_at'];
        $presence->recordLastSeen($actor->id, $now);
        if ($renewal['state_changed']) {
            try {
                BroadcastDirectoryPresenceChanged::dispatch($now);
            } catch (\Exception $exception) {
                report($exception);
                $this->scheduleRenewalSignal($now);
            }
        } else {
            $this->scheduleRenewalSignal($now);
        }

        if (config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true) {
            foreach ($actor->teams()->active()->pluck('teams.id') as $teamId) {
                $this->scheduleRenewalSignal($now, $teamId);
            }
        }

        return response()->noContent();
    }

    private function scheduleRenewalSignal(int $now, ?string $teamId = null): void
    {
        // Read at the end of the window so a later heartbeat cannot be lost behind an earlier one.
        $dueAt = (intdiv($now, 10) + 1) * 10;
        $signal = 'directory-presence:signal:'.$dueAt.($teamId === null ? '' : ':team:'.$teamId);
        if (! Cache::add($signal, true, 20)) {
            return;
        }

        try {
            BroadcastDirectoryPresenceChanged::dispatch($dueAt, $teamId)->delay(Carbon::createFromTimestampUTC($dueAt));
        } catch (\Exception $exception) {
            Cache::forget($signal);
            report($exception);
        }
    }
}
