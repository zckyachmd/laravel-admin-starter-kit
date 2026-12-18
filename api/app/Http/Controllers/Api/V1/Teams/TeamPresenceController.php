<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Realtime\DirectoryPresence;
use App\Platform\Realtime\ReverbTransport;
use App\Support\PublicIds;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class TeamPresenceController
{
    public function snapshot(Request $request, TeamPermissions $permissions, DirectoryPresence $presence): JsonResponse
    {
        $team = $this->authorizedTeam($request, $permissions);
        $query = $request->query();
        Validator::make($query, ['ids' => ['bail', 'required', 'array', 'list', 'max:50']])->validate();
        $ids = Validator::make($query, ['ids.*' => [
            'bail', 'required', 'string', 'distinct', 'regex:/\A'.PublicIds::PATTERN.'\z/',
        ]])->validate()['ids'];

        $members = $team->members()->whereIn('users.id', $ids)
            ->get(['users.id', 'users.is_disabled', 'users.requires_setup', 'users.last_seen_at']);
        $entries = $presence->entries($members);

        return response()->json(['data' => array_values(array_filter(array_map(
            static fn (string $id) => $entries[$id] ?? null,
            $ids,
        )))]);
    }

    public function authorizeChannel(Request $request, TeamPermissions $permissions, BroadcastManager $broadcast): JsonResponse
    {
        $team = $this->authorizedTeam($request, $permissions);
        $data = $request->validate([
            'socket_id' => ['required', 'string', 'regex:/\A[0-9]{1,20}\.[0-9]{1,20}\z/'],
            'channel_name' => ['required', 'string'],
        ]);
        abort_unless($data['channel_name'] === 'private-'.DirectoryPresence::teamChannel($team->id), 403);

        return ReverbTransport::signPrivateSubscription($request, $broadcast);
    }

    private function authorizedTeam(Request $request, TeamPermissions $permissions): Team
    {
        $actor = $request->user();
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team && DirectoryPresence::available($request), 404);
        abort_unless($actor instanceof User && $permissions->allows($actor, $team->id, PermissionCatalog::READ_USERS), 403);

        return $team;
    }
}
