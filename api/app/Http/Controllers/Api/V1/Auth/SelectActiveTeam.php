<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Auth\SelectTeamRequest;
use App\Models\User;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Http\JsonResponse;

final class SelectActiveTeam extends Controller
{
    public function __invoke(SelectTeamRequest $request, TeamPermissions $permissions): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $id = $request->integer('team_id');
        $team = collect($permissions->eligibleTeams($user))->firstWhere('id', '===', $id);
        abort_if($team === null, 403);

        // A session preference never authorizes another request or changes an explicit route scope.
        $request->session()->put('active_team_id', $id);

        return response()->json(['data' => ['active_team_id' => $id, 'active_team_name' => $team['name']]]);
    }
}
