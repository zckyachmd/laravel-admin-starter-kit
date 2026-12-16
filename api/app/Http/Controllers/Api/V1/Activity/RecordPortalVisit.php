<?php

namespace App\Http\Controllers\Api\V1\Activity;

use App\Http\Requests\V1\Activity\RecordPortalVisitRequest;
use App\Listeners\TraceApiRequest;
use App\Platform\Activity\ActivityRecorder;
use Symfony\Component\HttpFoundation\Response;

final class RecordPortalVisit
{
    public function __invoke(RecordPortalVisitRequest $request, ActivityRecorder $history): Response
    {
        $module = $request->validated('body.module');
        abort_unless(is_string($module) && array_key_exists($module, ActivityRecorder::VISIT_CAPABILITIES), 422);

        $actor = $request->user();
        $permission = ActivityRecorder::VISIT_CAPABILITIES[$module];
        abort_if($permission !== null && ! $actor->can($permission), 403);

        $history->moduleVisited($actor, $module, TraceApiRequest::requestId(request()));

        return response()->noContent();
    }
}
