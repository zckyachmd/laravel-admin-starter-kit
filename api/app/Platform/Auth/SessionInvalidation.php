<?php

namespace App\Platform\Auth;

use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Platform\Realtime\ReverbTransport;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Log;
use Throwable;

final class SessionInvalidation
{
    /** Delete the caller's already-authorized session scope on its own database connection. */
    public static function delete(Builder $sessions): int
    {
        $connection = $sessions->getConnection();
        if (! $connection instanceof Connection || ! ReverbTransport::enabled()) {
            return $sessions->delete();
        }

        return $connection->transaction(function () use ($connection, $sessions): int {
            $channels = (clone $sessions)
                ->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp)
                ->orderBy('id')->lockForUpdate()->pluck('id')
                ->filter(fn (mixed $id): bool => is_string($id) && preg_match('/\A[a-zA-Z0-9]{40}\z/', $id) === 1)
                ->map(fn (string $id): string => SessionRealtime::channel($id))->values()->all();
            $deleted = $sessions->delete();

            if ($deleted > 0 && $channels !== []) {
                try {
                    $connection->afterCommit(static fn () => self::publish($channels));
                } catch (Throwable) {
                    self::logFailures(count($channels));
                }
            }

            return $deleted;
        }, attempts: 3);
    }

    /** @param list<string> $channels */
    private static function publish(array $channels): void
    {
        $failures = 0;
        foreach ($channels as $channel) {
            try {
                BroadcastSessionRevoked::dispatch($channel)->beforeCommit();
            } catch (Throwable) {
                $failures++;
            }
        }

        if ($failures > 0) {
            self::logFailures($failures);
        }
    }

    private static function logFailures(int $count): void
    {
        try {
            Log::warning('auth.session.revocation_signal_failed', ['failures' => $count]);
        } catch (Throwable) {
            // A committed invalidation does not depend on the optional signal or log sink.
        }
    }
}
