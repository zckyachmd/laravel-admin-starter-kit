<?php

namespace App\Platform\Notifications;

use App\Jobs\WritePortalNotificationInbox;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class SendPortalNotification
{
    public function send(PortalNotificationType $type, NotificationAudience $audience, bool $webPush = true): string
    {
        WritePortalNotificationInbox::requireTransactionalQueue();
        $audience->validateTeamScope(config('permission.teams') === true);
        $id = (string) Str::uuid7();

        DB::transaction(function () use ($id, $type, $audience, $webPush): void {
            DB::table('portal_notification_dispatches')->insert(['id' => $id, 'created_at' => now()]);
            WritePortalNotificationInbox::enqueue(new WritePortalNotificationInbox($id, $type, $audience, $webPush));
        });

        return $id;
    }
}
