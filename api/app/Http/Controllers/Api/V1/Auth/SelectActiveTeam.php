<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Auth\SelectTeamRequest;
use App\Models\User;
use App\Platform\Auth\Access\TeamSelectionCookie;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Auth\Access\WorkspaceNavigation;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;

final class SelectActiveTeam extends Controller
{
    public function __invoke(SelectTeamRequest $request, TeamWorkspaceAccess $permissions, WorkspaceNavigation $navigation): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $value = $request->validated('team_id');
        $id = $value === null ? null : PublicIds::teamKey($value);
        abort_if($value !== null && $id === null, 403);
        $team = $permissions->select($user, $id);

        $snapshot = $navigation->for($user, $id, ($team['read_only'] ?? false) === true);

        return response()->json(['data' => [
            'active_team_id' => $team['public_id'] ?? null,
            ...($snapshot === null ? [] : ['navigation' => $snapshot]),
            ...($team === null ? [] : [
                'active_team_name' => $team['name'],
                ...isset($team['read_only']) ? ['active_team_read_only' => true] : [],
            ]),
        ]])->withCookie(TeamSelectionCookie::issue($request, $user, $id));
    }
}
