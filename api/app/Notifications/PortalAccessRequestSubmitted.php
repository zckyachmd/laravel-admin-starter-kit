<?php

namespace App\Notifications;

use App\Events\PortalNotificationCreated;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Str;

final class PortalAccessRequestSubmitted extends Notification
{
    public const string TYPE = 'portal_access_request_submitted';

    /** Call inside the transaction that creates the request and its audit entry. */
    public static function notifyReviewers(): void
    {
        User::query()->where('is_admin', true)->where('is_disabled', false)->where('requires_setup', false)
            ->select(['id', 'is_admin', 'is_disabled', 'requires_setup'])
            ->chunkById(100, function ($reviewers): void {
                foreach ($reviewers as $reviewer) {
                    if (! $reviewer->can(PermissionCatalog::CHANGE_MEMBER_STATUS)) {
                        continue;
                    }

                    $notification = new self;
                    $notification->id = (string) Str::uuid7();
                    $reviewer->notifyNow($notification);
                    PortalNotificationCreated::dispatch($notification->id, $reviewer->id, self::TYPE);
                }
            });
    }

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['database'];
    }

    public function databaseType(User $notifiable): string
    {
        return self::TYPE;
    }

    /** @return array<never, never> */
    public function toDatabase(User $notifiable): array
    {
        return [];
    }
}
