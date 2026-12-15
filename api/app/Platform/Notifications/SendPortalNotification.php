<?php

namespace App\Platform\Notifications;

use App\Events\PortalNotificationCreated;
use App\Jobs\WritePortalNotificationInbox;
use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use DomainException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use RuntimeException;

final class SendPortalNotification
{
    public function __construct(private readonly PortalPermissions $permissions) {}

    private const int BATCH_SIZE = 100;

    public function send(PortalNotificationType $type, NotificationAudience $audience, bool $webPush = true): string
    {
        $this->requireTransactionalQueue();
        $this->validateAudience($audience, config('permission.teams') === true);
        $id = (string) Str::uuid7();

        DB::transaction(function () use ($id, $type, $audience, $webPush): void {
            DB::table('portal_notification_dispatches')->insert(['id' => $id, 'created_at' => now()]);
            $this->enqueue(new WritePortalNotificationInbox($id, $type, $audience, $webPush));
        });

        return $id;
    }

    public function writeBatch(WritePortalNotificationInbox $job): void
    {
        $this->requireTransactionalQueue();

        DB::transaction(function () use ($job): void {
            $dispatch = DB::table('portal_notification_dispatches')->where('id', $job->dispatchId);
            $state = (clone $dispatch)->lockForUpdate()->first();
            // Retried, stale, and already-completed batches have no effect.
            if ($state === null || (int) $state->cursor !== $job->cursor) {
                return;
            }

            $scope = $this->permissions->roleDefinitionScope();
            if ($scope === null) {
                throw new RuntimeException('The Portal permission catalog is not ready for inbox fan-out.');
            }

            $this->validateAudience($job->audience, $scope !== []);
            $maxUserId = (int) ($state->max_user_id ?? User::query()->max('id'));
            $candidates = $this->candidates($job->audience, $scope !== [])
                ->where('id', '>', $job->cursor)->where('id', '<=', $maxUserId)
                ->orderBy('id')->limit(self::BATCH_SIZE)->pluck('id')->map(fn ($id): int => (int) $id)->all();

            // A matching audience is not a grant of Portal or notification access.
            $allowed = $this->permissions->allowedRecipientIds($candidates, $job->type->permission());
            if ($allowed !== []) {
                $now = now();
                $morph = (new User)->getMorphClass();
                $data = json_encode($job->type->inboxData(), JSON_THROW_ON_ERROR);
                $rows = [];
                foreach ($allowed as $recipientId) {
                    $rows[] = [
                        'id' => (string) Str::uuid7(), 'type' => $job->type->value,
                        'notifiable_type' => $morph, 'notifiable_id' => $recipientId, 'data' => $data,
                        'created_at' => $now, 'updated_at' => $now,
                    ];
                }
                DB::table('notifications')->insert($rows);
                foreach ($rows as $row) {
                    PortalNotificationCreated::dispatch($row['id'], $row['notifiable_id'], $job->type->value, $job->webPush);
                }
            }

            $last = $candidates[array_key_last($candidates)] ?? $job->cursor;
            if (count($candidates) < self::BATCH_SIZE || $last >= $maxUserId) {
                $dispatch->delete();

                return;
            }

            $dispatch->update(['cursor' => $last, 'max_user_id' => $maxUserId]);
            $this->enqueue(new WritePortalNotificationInbox($job->dispatchId, $job->type, $job->audience, $job->webPush, $last));
        }, attempts: 3);
    }

    private function requireTransactionalQueue(): void
    {
        $queueDatabase = config('queue.connections.database.connection') ?? DB::getDefaultConnection();
        if (config('queue.connections.database.driver') !== 'database' || $queueDatabase !== DB::getDefaultConnection()) {
            throw new RuntimeException('The notifications queue must use the application database connection.');
        }
    }

    private function enqueue(WritePortalNotificationInbox $job): void
    {
        // Jobs and checkpoints commit (or roll back) in the same database transaction.
        Queue::connection('database')->push($job, '', WritePortalNotificationInbox::QUEUE);
    }

    private function validateAudience(NotificationAudience $audience, bool $teams): void
    {
        if ($audience->teamId !== null && (! $teams || $audience->teamId < 1)) {
            throw new DomainException('A team audience requires an installed team scope.');
        }
        if ($audience->kind === 'role' && $teams && $audience->teamId === null) {
            throw new DomainException('A role audience requires an explicit team in teams mode.');
        }
    }

    /** @return Builder<User> */
    private function candidates(NotificationAudience $audience, bool $teams): Builder
    {
        $users = User::query()->where('is_admin', true)->where('is_disabled', false)->where('requires_setup', false)
            ->select('id');

        if ($audience->teamId !== null) {
            $users->whereIn('id', DB::table('portal_team_memberships')->where('portal_team_id', $audience->teamId)->select('user_id'));
        }

        if ($audience->kind === 'user') {
            return $users->whereKey($audience->id);
        }

        if ($audience->kind === 'role') {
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
