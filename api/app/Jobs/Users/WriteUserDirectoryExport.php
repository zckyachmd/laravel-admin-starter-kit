<?php

namespace App\Jobs\Users;

use App\Actions\Users\UserDirectory;
use App\Actions\Users\UserExportFiles;
use App\Enums\UserDirectoryExportColumn;
use App\Enums\UserDirectorySort;
use App\Events\NotificationCreated;
use App\Models\User;
use App\Models\UserDirectoryExport;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Notifications\NotificationType;
use App\Support\DisplayTimeZone;
use App\Support\SpreadsheetCsv;
use App\Support\SpreadsheetXlsx;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Throwable;

final class WriteUserDirectoryExport implements ShouldQueue
{
    use Queueable;

    private const int MAX_ROWS = 1000;

    public int $tries = 3;

    public int $timeout = 40;

    public function __construct(public readonly string $exportId)
    {
        $this->onConnection('database')->onQueue('default')->beforeCommit();
    }

    /** @return list<int> */
    public function backoff(): array
    {
        return [5, 30];
    }

    public static function queueReady(): bool
    {
        return config('queue.connections.database.driver') === 'database'
            && (config('queue.connections.database.connection') ?? DB::getDefaultConnection()) === DB::getDefaultConnection()
            && (int) config('queue.connections.database.retry_after') > 40;
    }

    public static function allowed(User $actor): bool
    {
        return ! $actor->is_disabled && ! $actor->requires_setup
            && Gate::forUser($actor)->allows('access-admin')
            && $actor->can(PermissionCatalog::EXPORT_USERS);
    }

    public function handle(UserDirectory $directory, ActivityRecorder $history): void
    {
        $export = UserDirectoryExport::query()->find($this->exportId);
        if ($export === null || $export->status !== 'queued' || $export->expires_at->lte(now()->addSeconds($this->timeout))) {
            return;
        }
        $actor = User::query()->find($export->user_id);
        if ($actor === null || ! self::allowed($actor)) {
            $this->finishFailure('unavailable');

            return;
        }

        $columns = $export->columns();
        try {
            $query = $directory->filtered($export->filters, $directory->teams($actor))->select('name');
            if (in_array(UserDirectoryExportColumn::ApplicationRole, $columns, true)) {
                $query->addSelect('is_admin')->addSelect(['platform_role' => PlatformRoles::nameForAccountColumn('users.id')]);
            }
            if (in_array(UserDirectoryExportColumn::AccountStatus, $columns, true)) {
                $query->addSelect(['is_disabled', 'requires_setup']);
            }
            foreach ([UserDirectoryExportColumn::LastLoginAt, UserDirectoryExportColumn::CreatedAt] as $timestamp) {
                if (in_array($timestamp, $columns, true)) {
                    $query->addSelect($timestamp->value);
                }
            }
            UserDirectorySort::from($export->filters['sort'] ?? UserDirectorySort::NameAsc->value)->apply($query);
            $users = $query->limit(self::MAX_ROWS + 1)->get();
        } catch (NotFoundHttpException) {
            $this->finishFailure('unavailable');

            return;
        }
        $count = $users->count();
        if ($count === 0 || $count > self::MAX_ROWS) {
            $this->finishFailure($count === 0 ? 'empty' : 'limit');

            return;
        }
        // Old queued exports have no saved zone; keep their original UTC behavior.
        $timeZone = DisplayTimeZone::valid($export->filters['timezone'] ?? null) ?? 'UTC';
        $rows = static function () use ($users, $export, $columns, $timeZone): \Generator {
            $id = $export->locale === 'id';
            yield array_map(static fn (UserDirectoryExportColumn $column): string => $column->heading($id, $timeZone), $columns);
            foreach ($users as $user) {
                yield array_map(static fn (UserDirectoryExportColumn $column): string => match ($column) {
                    UserDirectoryExportColumn::Name => $user->name,
                    UserDirectoryExportColumn::ApplicationRole => match ($user->getAttribute('platform_role')) {
                        PlatformRoles::SUPER_ADMIN => 'Super Admin',
                        PlatformRoles::APP_ADMIN => $id ? 'Admin Aplikasi' : 'App Admin',
                        default => $user->is_admin ? 'Admin' : ($id ? 'Pengguna' : 'User'),
                    },
                    UserDirectoryExportColumn::LastLoginAt => $user->last_login_at?->copy()->setTimezone($timeZone)->format('Y-m-d H:i:s P') ?? '',
                    UserDirectoryExportColumn::CreatedAt => $user->created_at?->copy()->setTimezone($timeZone)->format('Y-m-d H:i:s P') ?? '',
                    UserDirectoryExportColumn::AccountStatus => $user->requires_setup ? ($id ? 'Perlu penyiapan' : 'Setup required')
                        : ($user->is_disabled ? ($id ? 'Nonaktif' : 'Disabled') : ($id ? 'Aktif' : 'Active')),
                }, $columns);
            }
        };

        $this->put($export, $rows());
        DB::transaction(function () use ($actor, $directory, $count, $history): void {
            // Recheck owner, current permissions and scope before publishing the file.
            $current = User::query()->whereKey($actor->getKey())->lockForUpdate()->first();
            $export = UserDirectoryExport::query()->lockForUpdate()->find($this->exportId);
            if ($export === null || $export->status !== 'queued' || ! $export->expires_at->isFuture()) {
                return;
            }
            if ($current === null || ! self::allowed($current)) {
                $this->markFailure($export, 'unavailable');

                return;
            }
            try {
                $directory->filtered($export->filters, $directory->teams($current));
            } catch (NotFoundHttpException) {
                $this->markFailure($export, 'unavailable');

                return;
            }

            // For an accepted export the initial cleanup deadline may have been extended.
            $export->forceFill(['status' => 'ready', 'row_count' => $count, 'expires_at' => now()->addDay()])->saveOrFail();
            $history->directoryExported($current, $export->request_id);
            $this->notify($export, NotificationType::UserExportReady);
        }, 3);
    }

    public function failed(?Throwable $error): void
    {
        $this->finishFailure('failed');
    }

    /** @param iterable<list<string>> $rows */
    private function put(UserDirectoryExport $export, iterable $rows): void
    {
        $file = $export->format === 'xlsx' ? SpreadsheetXlsx::build($rows, $export->locale === 'id' ? 'Pengguna' : 'Users', themed: true) : null;
        $stream = $file === null ? tmpfile() : fopen($file, 'rb');
        try {
            if (! is_resource($stream)) {
                throw new RuntimeException('Unable to open an export stream.');
            }
            if ($file === null) {
                fwrite($stream, "\xef\xbb\xbf");
                foreach ($rows as $row) {
                    SpreadsheetCsv::writeRow($stream, $row);
                }
                rewind($stream);
            }
            UserExportFiles::put($export, $stream);
        } finally {
            if (is_resource($stream)) {
                fclose($stream);
            }
            if ($file !== null) {
                unlink($file);
            }
        }
    }

    private function finishFailure(string $failure): void
    {
        DB::transaction(function () use ($failure): void {
            $export = UserDirectoryExport::query()->lockForUpdate()->find($this->exportId);
            if ($export !== null && $export->status === 'queued' && $export->expires_at->isFuture()) {
                $this->markFailure($export, $failure);
            }
        }, 3);
    }

    private function markFailure(UserDirectoryExport $export, string $failure): void
    {
        $export->forceFill(['status' => 'failed', 'failure' => $failure])->saveOrFail();
        $actor = User::query()->find($export->user_id);
        if ($actor !== null && self::allowed($actor)) {
            $this->notify($export, NotificationType::UserExportFailed);
        }
    }

    private function notify(UserDirectoryExport $export, NotificationType $type): void
    {
        $recipient = $export->user_id;
        if ($recipient === null) {
            return;
        }

        DB::table('notifications')->insert([
            'id' => $export->id,
            'type' => $type->value,
            'notifiable_type' => (new User)->getMorphClass(),
            'notifiable_id' => $recipient,
            'data' => json_encode(['expires_at' => $export->expires_at->toISOString(), 'failure' => $export->failure, 'format' => $export->format], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // The existing private inbox refresh signal carries no notification data.
        NotificationCreated::dispatch($export->id, $recipient, $type->value, false);
    }
}
