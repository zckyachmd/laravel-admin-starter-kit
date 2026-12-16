<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Http\Requests\V1\Portal\RecordPortalVisitRequest;
use App\Listeners\TraceApiRequest;
use App\Platform\Activity\PortalHistory;
use Symfony\Component\HttpFoundation\Response;

final class RecordPortalVisit
{
    public function __invoke(RecordPortalVisitRequest $request, PortalHistory $history): Response
    {
        $module = $request->validated('body.module');
        abort_unless(is_string($module) && array_key_exists($module, PortalHistory::VISIT_CAPABILITIES), 422);

        $actor = $request->user();
        $permission = PortalHistory::VISIT_CAPABILITIES[$module];
        abort_if($permission !== null && ! $actor->can($permission), 403);

        $history->moduleVisited($actor, $module, TraceApiRequest::requestId(request()));

        return response()->noContent();
    }
}
