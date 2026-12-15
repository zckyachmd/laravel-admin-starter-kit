<?php

namespace App\Platform\Notifications;

use App\Notifications\PortalAccessRequestSubmitted;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\PortalPaths;

enum PortalNotificationType: string
{
    case AccessRequestSubmitted = PortalAccessRequestSubmitted::TYPE;

    /** @return array<never, never> */
    public function inboxData(): array
    {
        return match ($this) {
            self::AccessRequestSubmitted => [],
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
