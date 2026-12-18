<?php

namespace App\Platform\Notifications;

use App\Events\NotificationCreated;
use App\Jobs\Notifications\SendWebPush;
use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\WebPush\WebPushConfiguration;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use RuntimeException;

final class WriteNotificationBatch
{
    private const int BATCH_SIZE = 100;

    public function __construct(private readonly PortalPermissions $permissions, private readonly TeamPermissions $teams) {}

    public function writeBatch(WriteNotificationInbox $job): void
    {
        WriteNotificationInbox::requireTransactionalQueue();

        DB::transaction(function () use ($job): void {
            $dispatch = DB::table('notification_dispatches')->where('id', $job->dispatchId);
            $state = (clone $dispatch)->lockForUpdate()->first();
            // Retried, stale, and already-completed batches have no effect.
            if ($state === null || $state->cursor !== $job->cursor) {
                return;
            }

            $teamId = $state->team_id;
            if ($teamId !== $job->audience->teamId) {
                // Legacy team dispatches had no durable scope. Do not turn them into instance sends.
                throw new RuntimeException('Notification dispatch does not match its stored scope.');
            }
            if ($teamId !== null && (Team::query()->active()->whereKey($teamId)->lockForUpdate()->first(['id']) === null
                || $state->initiator_user_id === null
                || $this->teams->allowedAccountIds($teamId, [$state->initiator_user_id], $job->type->permission()) === [])) {
                // The actor no longer holds permission, or the team is no longer available.
                $dispatch->delete();

                return;
            }

            $scope = $teamId === null ? $this->permissions->roleDefinitionScope() : ['team_id' => $teamId];
            if ($scope === null) {
                throw new RuntimeException('The Portal permission catalog is not ready for inbox fan-out.');
            }

            $job->audience->validateTeamScope($scope !== []);
            $snapshot = DB::table('notification_dispatch_candidates');
            if ($job->cursor === null) {
                // Freeze the audience at the first batch; UUID sort order does not prove creation order.
                $snapshot->insertUsing(['dispatch_id', 'user_id'], $this->candidates($job->audience, $scope !== [])
                    ->selectRaw('? AS dispatch_id', [$job->dispatchId])->addSelect('id')->toBase());
            }

            /** @var list<string> $candidates */
            $candidates = $snapshot->where('dispatch_id', $job->dispatchId)
                ->when($job->cursor !== null, fn (QueryBuilder $query) => $query->where('user_id', '>', $job->cursor))
                ->orderBy('user_id')->limit(self::BATCH_SIZE + 1)->pluck('user_id')->all();
            $hasMore = count($candidates) > self::BATCH_SIZE;
            if ($hasMore) {
                array_pop($candidates);
            }

            // A matching audience is not a grant of Portal or notification access.
            $allowed = $teamId === null
                ? $this->permissions->allowedRecipientIds($candidates, $job->type->permission())
                : $this->teams->allowedAccountIds($teamId, $candidates, $job->type->permission());
            if ($allowed !== []) {
                $now = now();
                $morph = (new User)->getMorphClass();
                $data = json_encode($job->type->inboxData(), JSON_THROW_ON_ERROR);
                $rows = [];
                foreach ($allowed as $recipientId) {
                    $rows[] = [
                        'id' => (string) Str::uuid7(), 'type' => $job->type->value,
                        'notifiable_type' => $morph, 'notifiable_id' => $recipientId, 'data' => $data,
                        'team_id' => $teamId,
                        'created_at' => $now, 'updated_at' => $now,
                    ];
                }
                DB::table('notifications')->insert($rows);
                if ($job->webPush && WebPushConfiguration::vapid() !== null) {
                    if ((int) config('queue.connections.database.retry_after') <= SendWebPush::TIMEOUT) {
                        throw new RuntimeException('The Web Push queue retry interval must exceed the job timeout.');
                    }

                    // A committed inbox row must not depend on a later process dispatching its first push attempt.
                    $availableAt = $now->copy()->addSeconds(4);
                    $pushJobs = array_map(fn (array $row): SendWebPush => (new SendWebPush(
                        $row['id'], $row['notifiable_id'], $now->timestamp, $job->type, $teamId,
                    ))->delay($availableAt), $rows);
                    Queue::connection('database')->bulk($pushJobs, '', SendWebPush::QUEUE);
                }
                foreach ($rows as $row) {
                    NotificationCreated::dispatch($row['id'], $row['notifiable_id'], $job->type->value, $job->webPush, $teamId);
                }
            }

            if (! $hasMore) {
                $dispatch->delete();

                return;
            }

            $last = $candidates[array_key_last($candidates)];
            $dispatch->update(['cursor' => $last]);
            WriteNotificationInbox::enqueue(new WriteNotificationInbox($job->dispatchId, $job->type, $job->audience, $job->webPush, $last));
        }, attempts: 3);
    }

    /** @return Builder<User> */
    private function candidates(NotificationAudience $audience, bool $teams): Builder
    {
        $users = User::query()
            ->when($audience->teamId === null, fn (Builder $query) => $query->whereIn('id', DB::table(PlatformRoles::ASSIGNMENTS)->select('user_id')))
            ->where('is_disabled', false)->where('requires_setup', false);

        if ($audience->teamId !== null) {
            $users->whereIn('id', DB::table('team_memberships')->where('team_id', $audience->teamId)->select('user_id'));
        }

        if ($audience->kind === 'user') {
            return $users->whereKey($audience->id);
        }

        if ($audience->kind === 'role') {
            if ($audience->teamId === null) {
                return $users->whereIn('id', DB::table(PlatformRoles::ASSIGNMENTS)
                    ->whereIn('role_id', PlatformRoles::registered()->whereKey($audience->id)->select('id'))->select('user_id'));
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
