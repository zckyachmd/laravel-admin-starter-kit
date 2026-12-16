<?php

namespace App\Http\Controllers\Api\V1\Notifications;

use App\Http\Requests\V1\Notifications\PresentNotificationsRequest;
use App\Models\User;
use App\Platform\Notifications\InboxScope;
use App\Platform\Notifications\NotificationAlertDelivery;
use App\Platform\Notifications\NotificationType;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Notifications\DatabaseNotification;

final class NotificationsController
{
    public function index(Request $request): JsonResponse
    {
        $inbox = $this->inbox($request);
        $latest = (clone $inbox)->latest('created_at')->orderByDesc('id')->limit(25)->get();

        return response()->json([
            'data' => $latest->map(self::present(...))->all(),
            'meta' => ['unread_count' => $inbox->whereNull('read_at')->count()],
        ]);
    }

    public function read(Request $request): JsonResponse
    {
        $notification = $request->route('notification');
        abort_unless(is_string($notification), 404);
        $owned = $this->inbox($request)->whereKey($notification);
        // Compare and set keeps the original read time even when two tabs mark the same row.
        (clone $owned)->whereNull('read_at')->update(['read_at' => now()]);
        $entry = $owned->firstOrFail();

        return response()->json(['data' => self::present($entry)]);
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
        $notifications->reorder()->where('type', NotificationType::AccessRequestSubmitted->value);
        if ($scope->teamId === null) {
            $notifications->whereNull('team_id');
        } else {
            $notifications->where('team_id', $scope->teamId);
        }

        return $notifications;
    }

    /** @return array{id: string, type: string, created_at: string, read_at: string|null} */
    private static function present(DatabaseNotification $notification): array
    {
        return [
            'id' => $notification->id,
            'type' => $notification->type,
            'created_at' => $notification->created_at->toISOString(),
            'read_at' => $notification->read_at?->toISOString(),
        ];
    }
}
