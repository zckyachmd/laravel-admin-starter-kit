<?php

namespace App\Http\Controllers\Api\V1\Activity;

use App\Http\Requests\V1\Activity\RecordPortalVisitRequest;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\HistoryTeam;
use App\Platform\Activity\VisitModule;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Symfony\Component\HttpFoundation\Response;

final class RecordPortalVisit
{
    public function __invoke(RecordPortalVisitRequest $request, ActivityRecorder $history, TeamPermissions $permissions): Response
    {
        $module = VisitModule::from($request->validated('body.module'));

        $actor = $request->user();
        $permission = $module->permission();
        $teamId = HistoryTeam::id($request);
        if ($teamId === null) {
            abort_if($permission !== null && ! $actor->can($permission), 403);
        } else {
            abort_unless($module->allowsTeamScope(), 422);
            abort_unless($actor instanceof User && $permissions->allows($actor, $teamId, $permission ?? PermissionCatalog::ACCESS), 403);
        }

        $history->moduleVisited($actor, $module, TraceApiRequest::requestId($request), $teamId);

        return response()->noContent();
    }
}
