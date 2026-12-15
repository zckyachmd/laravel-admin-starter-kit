<?php

namespace App\Actions\Portal\Users;

use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Validation\ValidationException;

final class ApplyUserImport
{
    private const MAX_CANDIDATES = 25;

    /**
     * @param  list<array{line: int, data: ?array{name: string, email: string}, errors: list<string>}>  $rows
     * @return array{batch_id: int, counts: array{created: int, skipped: int, rejected: int}, data: list<array{line: int, status: string, reasons: list<string>}>}
     */
    public function handle(int $actorId, array $rows): array
    {
        if (count(array_filter($rows, static fn (array $row): bool => $row['data'] !== null)) > self::MAX_CANDIDATES) {
            throw ValidationException::withMessages(['file' => __('users.import_too_many_candidates', ['limit' => self::MAX_CANDIDATES])]);
        }

        $connection = (new User)->getConnection();

        try {
            return $connection->transaction(function () use ($actorId, $rows, $connection): array {
                $actor = User::query()->lockForUpdate()->find($actorId);
                abort_unless($actor?->can(PortalCapability::ImportUsers->value), 403);

                $counts = ['created' => 0, 'skipped' => 0, 'rejected' => 0];
                $outcomes = [];
                foreach ($rows as $row) {
                    $reasons = $row['errors'];
                    if ($row['data'] === null) {
                        $status = 'rejected';
                    } elseif ($this->create($row['data'])) {
                        $status = 'created';
                    } else {
                        $status = 'skipped';
                        $reasons = ['registered_email'];
                    }

                    $counts[$status]++;
                    $outcomes[] = ['line' => $row['line'], 'status' => $status, 'reasons' => $reasons];
                }

                $batchId = $connection->table('user_import_audits')->insertGetId([
                    'actor_id' => $actorId,
                    'created_at' => now('UTC'),
                    ...$counts,
                ]);

                return ['batch_id' => $batchId, 'counts' => $counts, 'data' => $outcomes];
            }, attempts: 3);
        } catch (QueryException) {
            // Database exceptions may contain email addresses and other insert bindings.
            abort(503, __('users.import_unavailable'));
        }
    }

    /** @param array{name: string, email: string} $data */
    private function create(array $data): bool
    {
        if (User::query()->whereRaw('LOWER(email) = ?', [$data['email']])->exists()) {
            return false;
        }

        $user = new User([...$data, 'password' => bin2hex(random_bytes(32))]);
        $user->is_admin = false;
        $user->is_disabled = true;
        $user->requires_setup = true;

        try {
            abort_unless($user->save(), 503, __('users.import_unavailable'));
            app(PortalPermissions::class)->syncAccountAccess($user);

            return true;
        } catch (UniqueConstraintViolationException $exception) {
            // A concurrent insert may have won. A locking read sees the committed row on MySQL.
            if (User::query()->where('email', $data['email'])->lockForUpdate()->first(['id']) === null) {
                throw $exception;
            }

            return false;
        }
    }
}
