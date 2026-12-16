<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\PortalAudit;
use Illuminate\Http\JsonResponse;

final class ListPortalAuditTrail
{
    private const LIMIT = 50;

    public function __invoke(): JsonResponse
    {
        $userClass = (new User)->getMorphClass();
        $entries = AuditLog::query()
            ->where('log_name', PortalAudit::LOG_NAME)
            ->whereIn('event', [PortalAudit::PUSH_PREFERENCE_CHANGED, PortalAudit::PORTAL_SETTING_CHANGED])
            ->where('causer_type', $userClass)->whereNotNull('causer_id')
            ->where(function ($query) use ($userClass): void {
                $query->where(function ($query) use ($userClass): void {
                    $query->where('event', PortalAudit::PUSH_PREFERENCE_CHANGED)
                        ->where('subject_type', $userClass)->whereNotNull('subject_id');
                })->orWhere(function ($query): void {
                    $query->where('event', PortalAudit::PORTAL_SETTING_CHANGED)
                        ->whereNull('subject_type')->whereNull('subject_id');
                });
            })
            ->orderByDesc('created_at')->orderByDesc('id')->limit(self::LIMIT + 1)
            ->get(['id', 'event', 'causer_id', 'subject_id', 'attribute_changes', 'created_at']);

        $data = [];
        foreach ($entries->take(self::LIMIT) as $entry) {
            $fields = $entry->event === PortalAudit::PUSH_PREFERENCE_CHANGED
                ? ['web_push_enabled'] : PortalAudit::PORTAL_SETTING_FIELDS;

            foreach ($fields as $field) {
                $before = data_get($entry->attribute_changes, 'old.'.$field);
                $after = data_get($entry->attribute_changes, 'attributes.'.$field);
                if (! is_bool($before) || ! is_bool($after) || $before === $after || $entry->created_at === null) {
                    continue;
                }

                $data[] = [
                    'actor_id' => (int) $entry->causer_id,
                    'subject_user_id' => $entry->subject_id === null ? null : (int) $entry->subject_id,
                    'event' => $entry->event,
                    'field' => $field,
                    'before' => $before,
                    'after' => $after,
                    'occurred_at' => $entry->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
                ];
                break;
            }
        }

        return response()->json(['data' => $data, 'has_more' => $entries->count() > self::LIMIT]);
    }
}
