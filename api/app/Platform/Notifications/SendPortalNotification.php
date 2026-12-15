<?php

namespace App\Platform\Notifications;

use App\Events\PortalNotificationCreated;
use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use DomainException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class SendPortalNotification
{
    public function __construct(private readonly PortalPermissions $permissions) {}

    public function send(PortalNotificationType $type, NotificationAudience $audience, bool $webPush = true): int
    {
        $scope = $this->permissions->roleDefinitionScope();
        if ($scope === null) {
            return 0;
        }

        return DB::transaction(function () use ($type, $audience, $scope, $webPush): int {
            $sent = 0;
            $this->candidates($audience, $scope !== [])->chunkById(100, function ($users) use ($type, $webPush, &$sent): void {
                foreach ($users as $recipient) {
                    // An audience is not an access grant. The normal inbox policy still applies.
                    if (! $this->permissions->allows($recipient, $type->permission())) {
                        continue;
                    }

                    $notification = $type->notification();
                    $notification->id = (string) Str::uuid7();
                    $recipient->notifyNow($notification);
                    PortalNotificationCreated::dispatch($notification->id, $recipient->id, $type->value, $webPush);
                    $sent++;
                }
            });

            return $sent;
        });
    }

    /** @return Builder<User> */
    private function candidates(NotificationAudience $audience, bool $teams): Builder
    {
        $users = User::query()->where('is_admin', true)->where('is_disabled', false)->where('requires_setup', false)
            ->select(['id', 'is_admin', 'is_disabled', 'requires_setup']);

        if ($audience->teamId !== null) {
            if (! $teams || $audience->teamId < 1) {
                throw new DomainException('A team audience requires an installed team scope.');
            }

            $users->whereIn('id', DB::table('portal_team_memberships')->where('portal_team_id', $audience->teamId)->select('user_id'));
        }

        if ($audience->kind === 'user') {
            return $users->whereKey($audience->id);
        }

        if ($audience->kind === 'role') {
            if ($teams && $audience->teamId === null) {
                throw new DomainException('A role audience requires an explicit team in teams mode.');
            }

            $names = config('permission.table_names');
            $columns = config('permission.column_names');
            $pivot = DB::table($names['model_has_roles'].' as assignment')
                ->join($names['roles'].' as role', 'role.id', '=', 'assignment.'.($columns['role_pivot_key'] ?? 'role_id'))
                ->where('role.id', $audience->id)->where('role.guard_name', 'web')
                ->where('assignment.model_type', (new User)->getMorphClass())
                ->when($teams, fn (QueryBuilder $query) => $query
                    ->where('role.'.$columns['team_foreign_key'], $audience->teamId)
                    ->where('assignment.'.$columns['team_foreign_key'], $audience->teamId))
                ->select('assignment.'.$columns['model_morph_key']);

            return $users->whereIn('id', $pivot);
        }

        return $users;
    }
}
