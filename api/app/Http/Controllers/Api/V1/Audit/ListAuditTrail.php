<?php

namespace App\Http\Controllers\Api\V1\Audit;

use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Activity\HistoryTeam;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListAuditTrail
{
    private const int LIMIT = 50;

    public function __invoke(AuditTrailEntry $projection, Request $request): JsonResponse
    {
        $userClass = (new User)->getMorphClass();
        $entries = AuditLog::query()->where('team_id', HistoryTeam::id($request))
            ->where('log_name', AuditLogWriter::LOG_NAME)
            ->whereIn('event', AuditTrailEntry::EVENTS)
            ->whereNotNull('created_at')
            ->orderByDesc('created_at')->orderByDesc('id')
            ->select(['id', 'event', 'causer_type', 'causer_id', 'subject_type', 'subject_id', 'attribute_changes', 'properties', 'created_at'])
            ->lazy(self::LIMIT + 1);

        $data = [];
        foreach ($entries as $entry) {
            $row = $projection->project($entry, $userClass);
            if ($row === null) {
                continue;
            }
            if (count($data) === self::LIMIT) {
                return response()->json(['data' => $data, 'has_more' => true]);
            }
            $data[] = $row;
        }

        return response()->json(['data' => $data, 'has_more' => false]);
    }
}
