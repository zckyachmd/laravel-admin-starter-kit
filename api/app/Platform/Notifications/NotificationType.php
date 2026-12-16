<?php

namespace App\Platform\Notifications;

use App\Platform\Auth\Access\AccessRequestReview;
use App\Platform\PortalPaths;

enum NotificationType: string
{
    case AccessRequestSubmitted = 'portal_access_request_submitted';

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
            self::AccessRequestSubmitted => AccessRequestReview::CAPABILITY,
        };
    }

    /** @return array{title: string, body: string, url: string} */
    public function pushMessage(?int $teamId = null): array
    {
        if ($teamId !== null) {
            return [
                'title' => 'New notification',
                'body' => 'Open the Portal to view.',
                'url' => PortalPaths::path('dashboard'),
            ];
        }

        // Do not put recipient or business record details on the lock screen.
        return match ($this) {
            self::AccessRequestSubmitted => [
                'title' => 'New access request',
                'body' => 'Open the Portal to review.',
                'url' => PortalPaths::path('access-requests'),
            ],
        };
    }
}
