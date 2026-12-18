<?php

namespace App\Platform\Notifications;

use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\User;
use App\Platform\Auth\Access\TeamPermissions;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

final class SendNotification
{
    public function __construct(private readonly TeamPermissions $teams) {}

    /** Instance sends are server-only; team sends also require an authorized initiator. */
    public function send(NotificationType $type, NotificationAudience $audience, bool $webPush = true, ?User $initiator = null): string
    {
        if ($type->isPrivateFactorRecovery() || $type === NotificationType::TeamInvitationReceived) {
            throw new DomainException('Private notices are created only within their owning workflow.');
        }
        WriteNotificationInbox::requireTransactionalQueue();
        $audience->validateTeamScope(config('permission.teams') === true);
        if ($audience->teamId !== null && ($initiator === null
            || ! $this->teams->allows($initiator, $audience->teamId, $type->permission()))) {
            throw new DomainException('The initiator cannot send this notification in the selected team.');
        }

        if ($audience->teamId !== null && $audience->kind === 'role'
            && ! Role::query()->whereKey($audience->id)->where('guard_name', 'web')
                ->where(config('permission.column_names.team_foreign_key'), $audience->teamId)->exists()) {
            throw new DomainException('The selected role does not belong to this team.');
        }

        $id = (string) Str::uuid7();

        DB::transaction(function () use ($id, $type, $audience, $webPush, $initiator): void {
            DB::table('notification_dispatches')->insert([
                'id' => $id,
                'team_id' => $audience->teamId,
                'initiator_user_id' => $audience->teamId === null ? null : $initiator?->getKey(),
                'created_at' => now(),
            ]);
            WriteNotificationInbox::enqueue(new WriteNotificationInbox($id, $type, $audience, $webPush));
        });

        return $id;
    }
}
