<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Actions\Teams\ReviewTeamInvitations;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Auth\Access\WorkspaceNavigation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadTeamWorkspaceNavigation
{
    public function __invoke(Request $request, WorkspaceNavigation $navigation, ReviewTeamInvitations $invitations): JsonResponse
    {
        $actor = $request->user('web');
        $team = $request->attributes->get(Team::class);
        abort_unless($actor instanceof User && $team instanceof Team, 404);

        $observer = $request->attributes->get(TeamWorkspaceAccess::OBSERVER_ATTRIBUTE) === true;
        $snapshot = $observer ? null : $navigation->for($actor, $team->id, false);

        return response()->json(['data' => [
            'invitations' => ! $observer && $invitations->allowed($actor, $team->id),
            'access_requests' => ($snapshot['access_requests'] ?? false) === true,
            'activity' => ($snapshot['activity'] ?? false) === true,
            'audit_trail' => ($snapshot['audit_trail'] ?? false) === true,
        ]]);
    }
}
