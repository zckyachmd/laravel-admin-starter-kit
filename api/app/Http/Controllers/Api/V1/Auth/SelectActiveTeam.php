<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Auth\SelectTeamRequest;
use App\Models\User;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Auth\Access\WorkspaceNavigation;
use Illuminate\Http\JsonResponse;

final class SelectActiveTeam extends Controller
{
    public function __invoke(SelectTeamRequest $request, TeamWorkspaceAccess $permissions, WorkspaceNavigation $navigation): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $value = $request->validated('team_id');
        $id = $value === null ? null : (int) $value;
        $team = $permissions->select($user, $id);

        // A session preference never authorizes another request or changes an explicit route scope.
        $request->session()->put('active_team_id', $id);

        $snapshot = $navigation->for($user, $id, ($team['read_only'] ?? false) === true);

        return response()->json(['data' => [
            'active_team_id' => $id,
            ...($snapshot === null ? [] : ['navigation' => $snapshot]),
            ...($team === null ? [] : [
                'active_team_name' => $team['name'],
                ...isset($team['read_only']) ? ['active_team_read_only' => true] : [],
            ]),
        ]]);
    }
}
