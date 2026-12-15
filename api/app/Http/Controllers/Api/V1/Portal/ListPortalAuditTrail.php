<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Models\User;
use App\Platform\Activity\PortalHistory;
use Illuminate\Http\JsonResponse;
use Spatie\Activitylog\Models\Activity;

final class ListPortalAuditTrail
{
    private const LIMIT = 50;

    public function __invoke(): JsonResponse
    {
        $userClass = (new User)->getMorphClass();
        $entries = Activity::query()
            ->where('log_name', PortalHistory::AUDIT)
            ->where('event', PortalHistory::PUSH_PREFERENCE_CHANGED)
            ->where('causer_type', $userClass)->whereNotNull('causer_id')
            ->where('subject_type', $userClass)->whereNotNull('subject_id')
            ->orderByDesc('id')->limit(self::LIMIT + 1)
            ->get(['id', 'causer_id', 'subject_id', 'attribute_changes', 'created_at']);

        $data = [];
        foreach ($entries->take(self::LIMIT) as $entry) {
            $before = data_get($entry->attribute_changes, 'old.web_push_enabled');
            $after = data_get($entry->attribute_changes, 'attributes.web_push_enabled');
            if (! is_bool($before) || ! is_bool($after) || $entry->created_at === null) {
                continue;
            }

            $data[] = [
                'actor_id' => (int) $entry->causer_id,
                'subject_user_id' => (int) $entry->subject_id,
                'event' => PortalHistory::PUSH_PREFERENCE_CHANGED,
                'field' => 'web_push_enabled',
                'before' => $before,
                'after' => $after,
                'occurred_at' => $entry->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
            ];
        }

        return response()->json(['data' => $data, 'has_more' => $entries->count() > self::LIMIT]);
    }
}
