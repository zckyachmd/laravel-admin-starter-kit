<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Notifications\Notification;

final class PortalAccessRequestSubmitted extends Notification
{
    public const string TYPE = 'portal_access_request_submitted';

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
