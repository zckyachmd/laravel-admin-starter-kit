<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Enums\UserStatusReason;
use App\Http\Requests\V1\Users\ListUserStatusHistoryRequest;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Development\LocalUsersDemo;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

class ListUserStatusHistory
{
    public function __invoke(ListUserStatusHistoryRequest $request): JsonResponse
    {
        $targetId = PublicIds::userKey($request->validated('user_id'));
        $target = User::query()->select('id')->findOrFail($targetId);

        $canReviewReasons = $request->user()->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $actorIdExpression = $target->getConnection()->getDriverName() === 'mysql' ? 'CAST(actor.id AS CHAR)' : 'CAST(actor.id AS TEXT)';
        $history = $target->getConnection()->table('audit_log as audit')
            ->leftJoin('users as actor', fn ($join) => $join->on($target->getConnection()->raw($actorIdExpression), '=', 'audit.causer_id')
                ->where('audit.causer_type', $target->getMorphClass()))
            ->whereNull('audit.team_id')->where(function ($events): void {
                $events->where(fn ($real) => $real->where('audit.log_name', 'portal_audit')->where('audit.event', 'user_status_changed'));
                if (LocalUsersDemo::historyVisible()) {
                    $events->orWhere(fn ($demo) => $demo->where('audit.log_name', LocalUsersDemo::HISTORY_LOG)
                        ->where('audit.event', LocalUsersDemo::HISTORY_EVENT));
                }
            })
            ->where('audit.subject_type', $target->getMorphClass())->where('audit.subject_id', $targetId)
            ->orderByDesc('audit.created_at')->orderByDesc('audit.id')
            ->paginate(
                perPage: 25,
                columns: ['audit.id', 'audit.log_name', 'actor.name as actor_name', 'audit.attribute_changes', 'audit.created_at',
                    ...($canReviewReasons ? ['audit.properties'] : [])],
                page: (int) $request->validated('page', 1),
            );

        $records = [];
        foreach ($history->items() as $record) {
            $changes = json_decode((string) $record->attribute_changes, true);
            $properties = $canReviewReasons ? json_decode((string) $record->properties, true) : null;
            $reason = $canReviewReasons
                ? UserStatusReason::published($properties['reason'] ?? null, $properties['reason_detail'] ?? null)
                : null;
            $records[] = [
                'id' => (int) $record->id,
                'actor_name' => $record->log_name === LocalUsersDemo::HISTORY_LOG ? __('users.demo_history_actor') : $record->actor_name,
                'old_is_disabled' => (bool) $changes['old']['is_disabled'],
                'new_is_disabled' => (bool) $changes['attributes']['is_disabled'],
                ...($canReviewReasons ? ($reason ?? ['reason' => null, 'reason_detail' => null]) : []),
                'occurred_at' => Carbon::parse($record->created_at, 'UTC')->format('Y-m-d\TH:i:s\Z'),
            ];
        }

        return response()->json([
            'data' => $records,
            'meta' => [
                'current_page' => $history->currentPage(),
                'last_page' => $history->lastPage(),
                'per_page' => $history->perPage(),
                'total' => $history->total(),
            ],
        ]);
    }
}
