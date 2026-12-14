<?php

namespace App\Http\Controllers\Portal\Users;

use App\Http\Requests\Portal\Users\ListPortalUserStatusHistoryRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

class ListPortalUserStatusHistory
{
    public function __invoke(ListPortalUserStatusHistoryRequest $request): JsonResponse
    {
        $targetId = (int) $request->validated('user_id');
        $target = User::query()->select('id')->findOrFail($targetId);

        $history = $target->getConnection()->table('user_status_audits as audit')
            ->leftJoin('users as actor', 'actor.id', '=', 'audit.actor_id')
            ->where('audit.target_id', $targetId)
            ->orderByDesc('audit.id')
            ->paginate(
                perPage: 25,
                columns: ['audit.id', 'actor.name as actor_name', 'audit.old_is_disabled', 'audit.new_is_disabled', 'audit.created_at'],
                page: (int) $request->validated('page', 1),
            );

        $records = [];
        foreach ($history->items() as $record) {
            $records[] = [
                'id' => (int) $record->id,
                'actor_name' => $record->actor_name,
                'old_is_disabled' => (bool) $record->old_is_disabled,
                'new_is_disabled' => (bool) $record->new_is_disabled,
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
