<?php

namespace App\Platform\Notifications;

use App\Jobs\Notifications\WriteNotificationInbox;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class SendNotification
{
    public function send(NotificationType $type, NotificationAudience $audience, bool $webPush = true): string
    {
        WriteNotificationInbox::requireTransactionalQueue();
        $audience->validateTeamScope(config('permission.teams') === true);
        $id = (string) Str::uuid7();

        DB::transaction(function () use ($id, $type, $audience, $webPush): void {
            DB::table('notification_dispatches')->insert(['id' => $id, 'created_at' => now()]);
            WriteNotificationInbox::enqueue(new WriteNotificationInbox($id, $type, $audience, $webPush));
        });

        return $id;
    }
}
