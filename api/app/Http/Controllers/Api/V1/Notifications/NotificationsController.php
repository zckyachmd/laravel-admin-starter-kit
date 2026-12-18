<?php

namespace App\Http\Controllers\Api\V1\Notifications;

use App\Http\Requests\V1\Notifications\PresentNotificationsRequest;
use App\Models\User;
use App\Platform\Notifications\InboxCursor;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\NotificationAlertDelivery;
use App\Platform\Notifications\NotificationType;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Notifications\DatabaseNotification;

final class NotificationsController
{
    private const int PAGE_SIZE = 25;

    public function index(Request $request): JsonResponse
    {
        $scope = InboxScope::forRequest($request);
        $inbox = $this->scopedInbox($scope);
        /** @var array{filter?: string, cursor?: string} $query */
        $query = $request->validate([
            'filter' => ['sometimes', 'string', 'in:all,unread'],
            'cursor' => ['sometimes', 'string', 'max:1024'],
        ]);
        $filter = $query['filter'] ?? 'all';
        $page = clone $inbox;
        if ($filter === 'unread') {
            $page->whereNull('read_at');
        }
        if (isset($query['cursor'])) {
            [$created, $id] = InboxCursor::decode($scope, $filter, $query['cursor']);
            $page->where(fn (Builder $rows) => $rows->where('created_at', '<', $created)
                ->orWhere(fn (Builder $tie) => $tie->where('created_at', $created)->where('id', '<', $id)));
        }

        $rows = $page->latest('created_at')->orderByDesc('id')->limit(self::PAGE_SIZE + 1)->get();
        $latest = $rows->take(self::PAGE_SIZE);
        $last = $latest->last();

        return response()->json([
            'data' => $latest->map(self::present(...))->all(),
            'meta' => [
                'unread_count' => $inbox->whereNull('read_at')->count(),
                'next_cursor' => $rows->count() > self::PAGE_SIZE && $last !== null ? InboxCursor::encode($scope, $filter, $last) : null,
            ],
        ]);
    }

    public function read(Request $request): JsonResponse
    {
        $notification = $request->route('notification');
        abort_unless(is_string($notification), 404);
        $inbox = $this->inbox($request);
        $owned = (clone $inbox)->whereKey($notification);
        // Compare and set keeps the original read time even when two tabs mark the same row.
        (clone $owned)->whereNull('read_at')->update(['read_at' => now()]);
        $entry = $owned->firstOrFail();

        return response()->json([
            'data' => self::present($entry),
            'meta' => ['unread_count' => $inbox->whereNull('read_at')->count()],
        ]);
    }

    public function presentForeground(PresentNotificationsRequest $request): JsonResponse
    {
        $scope = InboxScope::forRequest($request);
        $inbox = $this->scopedInbox($scope);
        /** @var array{installation_id: string, endpoint_hash?: string|null, notification_ids: list<string>, receipt?: string} $data */
        $data = $request->validated();
        $recipientKey = NotificationAlertDelivery::foregroundKey($scope->user, $data['installation_id'], $data['endpoint_hash'] ?? null);

        $acknowledging = isset($data['receipt']);
        $receipt = $data['receipt'] ?? bin2hex(random_bytes(32));
        $presented = [];
        foreach ($data['notification_ids'] as $id) {
            $accepted = $acknowledging
                ? NotificationAlertDelivery::acknowledgeForeground($inbox, $id, $recipientKey, $receipt)
                : NotificationAlertDelivery::reserveForeground($inbox, $id, $recipientKey, $receipt);
            if ($accepted) {
                $presented[] = $id;
            }
        }

        return response()->json(['data' => $presented] + (! $acknowledging && $presented !== [] ? ['receipt' => $receipt] : []));
    }

    /** @return MorphMany<DatabaseNotification, User> */
    private function inbox(Request $request): MorphMany
    {
        return $this->scopedInbox(InboxScope::forRequest($request));
    }

    /** @return MorphMany<DatabaseNotification, User> */
    private function scopedInbox(InboxScope $scope): MorphMany
    {
        $notifications = $scope->user->notifications();
        $notifications->reorder()->whereIn('type', InboxScope::readableTypes($scope->user, $scope->teamId));
        if ($scope->teamId === null) {
            $notifications->whereNull('team_id');
        } else {
            $notifications->where(fn (Builder $rows) => $rows->where('team_id', $scope->teamId)
                ->orWhere(fn (Builder $personal) => $personal->whereNull('team_id')
                    ->whereIn('type', [...NotificationType::privateFactorRecoveryTypes(), NotificationType::TeamInvitationReceived->value])));
        }

        return $notifications;
    }

    /** @return array<string, mixed> */
    private static function present(DatabaseNotification $notification): array
    {
        $format = $notification->data['format'] ?? null;

        return [
            'id' => $notification->id,
            'type' => $notification->type,
            'created_at' => $notification->created_at->toISOString(),
            'read_at' => $notification->read_at?->toISOString(),
            ...($notification->type === NotificationType::UserExportReady->value ? [
                'expires_at' => $notification->data['expires_at'],
                ...(in_array($format, ['csv', 'xlsx'], true) ? ['format' => $format] : []),
            ] : []),
            ...($notification->type === NotificationType::UserExportFailed->value ? [
                'failure' => $notification->data['failure'],
            ] : []),
        ];
    }
}
