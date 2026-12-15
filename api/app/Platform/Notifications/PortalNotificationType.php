<?php

namespace App\Platform\Notifications;

use App\Notifications\PortalAccessRequestSubmitted;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\PortalPaths;
use Illuminate\Notifications\Notification;

enum PortalNotificationType: string
{
    case AccessRequestSubmitted = PortalAccessRequestSubmitted::TYPE;

    public function notification(): Notification
    {
        return match ($this) {
            self::AccessRequestSubmitted => new PortalAccessRequestSubmitted,
        };
    }

    public function permission(): string
    {
        return match ($this) {
            self::AccessRequestSubmitted => PermissionCatalog::CHANGE_MEMBER_STATUS,
        };
    }

    /** @return array{title: string, body: string, url: string} */
    public function pushMessage(): array
    {
        // Do not put recipient or business record details on the lock screen.
        return match ($this) {
            self::AccessRequestSubmitted => [
                'title' => 'New access request',
                'body' => 'Open the Portal to review.',
                'url' => PortalPaths::path('users'),
            ],
        };
    }
}
