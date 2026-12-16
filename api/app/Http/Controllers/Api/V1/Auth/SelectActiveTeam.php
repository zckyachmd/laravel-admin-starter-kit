<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Auth\SelectTeamRequest;
use App\Models\User;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use Illuminate\Http\JsonResponse;

final class SelectActiveTeam extends Controller
{
    public function __invoke(SelectTeamRequest $request, TeamWorkspaceAccess $permissions): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $value = $request->validated('team_id');
        $id = $value === null ? null : (int) $value;
        $team = $id === null ? null : collect($permissions->choices($user))->firstWhere('id', '===', $id);
        abort_if($id === null ? ! $user->can('access-admin') : $team === null, 403);

        // A session preference never authorizes another request or changes an explicit route scope.
        $request->session()->put('active_team_id', $id);

        return response()->json(['data' => [
            'active_team_id' => $id,
            ...($team === null ? [] : [
                'active_team_name' => $team['name'],
                ...isset($team['read_only']) ? ['active_team_read_only' => true] : [],
            ]),
        ]]);
    }
}
