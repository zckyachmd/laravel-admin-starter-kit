<?php

namespace App\Platform\Realtime;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

final class DirectoryPresence
{
    public const CHANNEL = 'directory.presence';

    public const EVENT = 'directory.presence-changed';

    private const LEASE_SECONDS = 90;

    private const OBSERVATION_SECONDS = 600;

    public static function available(Request $request): bool
    {
        $store = config('cache.default');

        return config('realtime.directory_presence') === true
            && is_string($store)
            && in_array(config("cache.stores.{$store}.driver"), ['database', 'redis'], true)
            && ReverbTransport::capability($request) !== null;
    }

    public function renew(int $account, string $sessionId, string $tabId, bool $active): void
    {
        $key = self::key($account);
        $tab = hash('sha256', $sessionId.'|'.$tabId);
        try {
            Cache::lock($key.':lock', 5)->block(1, static function () use ($key, $tab, $active): void {
                $now = now()->timestamp;
                $entries = Cache::get($key, []);
                $entries = array_filter($entries, static fn (array $entry) => $entry['until'] > $now);
                if (! isset($entries[$tab]) && count($entries) >= 12) {
                    return;
                }
                $entries[$tab] = ['active' => $active, 'until' => $now + self::LEASE_SECONDS];
                Cache::put($key, $entries, self::OBSERVATION_SECONDS);
            });
        } catch (LockTimeoutException) {
            abort(503, 'Presence is temporarily unavailable.');
        }
    }

    /** @param list<int> $accounts
     * @return array<int, array{state: 'online'|'idle'|'offline', expires_at: string}>
     */
    public function snapshot(array $accounts): array
    {
        $entries = Cache::many(array_map(self::key(...), $accounts));
        $now = now()->timestamp;
        $statuses = [];
        foreach ($accounts as $account) {
            $leases = $entries[self::key($account)] ?? null;
            if (! is_array($leases) || $leases === []) {
                continue;
            }
            $live = $active = $last = 0;
            foreach ($leases as $lease) {
                $last = max($last, $lease['until']);
                if ($lease['until'] > $now) {
                    $live = max($live, $lease['until']);
                    if ($lease['active']) {
                        $active = max($active, $lease['until']);
                    }
                }
            }
            $until = $active ?: ($live ?: ($last - self::LEASE_SECONDS + self::OBSERVATION_SECONDS));
            if ($until > $now) {
                $statuses[$account] = [
                    'state' => $active ? 'online' : ($live ? 'idle' : 'offline'),
                    'expires_at' => Carbon::createFromTimestampUTC($until)->toIso8601String(),
                ];
            }
        }

        return $statuses;
    }

    private static function key(int $account): string
    {
        return 'directory-presence:account:'.$account;
    }
}
