<?php

namespace App\Platform\Notifications;

use App\Platform\Auth\Access\AccessRequestReview;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\PortalPaths;

enum NotificationType: string
{
    case TeamInvitationReceived = 'team_invitation_received';

    case AccessRequestSubmitted = 'portal_access_request_submitted';

    case UserExportReady = 'user_directory_export_ready';

    case UserExportFailed = 'user_directory_export_failed';

    case UserFactorRecoveryRequested = 'user_sign_in_factor_recovery_requested';

    case UserFactorRecoveryCompleted = 'user_sign_in_factor_recovery_completed';

    public function isPrivateFactorRecovery(): bool
    {
        return $this === self::UserFactorRecoveryRequested || $this === self::UserFactorRecoveryCompleted;
    }

    /** @return list<string> */
    public static function privateFactorRecoveryTypes(): array
    {
        return [self::UserFactorRecoveryRequested->value, self::UserFactorRecoveryCompleted->value];
    }

    /** @return array<never, never> */
    public function inboxData(): array
    {
        return [];
    }

    public function permission(): string
    {
        return match ($this) {
            self::AccessRequestSubmitted => AccessRequestReview::CAPABILITY,
            self::UserExportReady, self::UserExportFailed => PermissionCatalog::EXPORT_USERS,
            self::UserFactorRecoveryRequested, self::UserFactorRecoveryCompleted, self::TeamInvitationReceived => PermissionCatalog::MANAGE_OWN_ACCOUNT,
        };
    }

    /** @return array{title: string, body: string, url: string} */
    public function pushMessage(?string $teamId = null): array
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
            self::UserExportReady, self::UserExportFailed, self::UserFactorRecoveryRequested, self::UserFactorRecoveryCompleted, self::TeamInvitationReceived => [
                'title' => 'New notification',
                'body' => 'Open the Portal to view.',
                'url' => PortalPaths::path('dashboard'),
            ],
            self::AccessRequestSubmitted => [
                'title' => 'New access request',
                'body' => 'Open the Portal to review.',
                'url' => PortalPaths::path('access-requests'),
            ],
        };
    }
}
