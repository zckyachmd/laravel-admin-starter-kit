<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Realtime\DirectoryPresence;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;

final class RenewPresence
{
    public function __invoke(Request $request, DirectoryPresence $presence, BroadcastManager $broadcast, TeamWorkspaceAccess $workspaces): Response
    {
        abort_unless(DirectoryPresence::available($request), 404);
        $actor = $request->user();
        abort_if($request->session()->has('login.id') || $actor->is_disabled || $actor->requires_setup, 403);
        abort_unless($actor->can('access-admin') || (config('permission.teams') === true
            && config('auth.access.team_workspace_enabled') === true && $workspaces->current($actor, null) !== null), 403);
        $data = $request->validate(['tab_id' => ['required', 'uuid'], 'active' => ['required', 'boolean:strict']]);
        $presence->renew($actor->id, $request->session()->getId(), strtolower($data['tab_id']), $data['active']);

        // One opaque invalidation at a time per instance. No account IDs or status in the signal.
        if (Cache::add('directory-presence:signal', true, 10)) {
            try {
                ReverbTransport::publishPrivate($broadcast, DirectoryPresence::CHANNEL, DirectoryPresence::EVENT);
            } catch (\Exception $exception) {
                report($exception);
            }
        }

        return response()->noContent();
    }
}
