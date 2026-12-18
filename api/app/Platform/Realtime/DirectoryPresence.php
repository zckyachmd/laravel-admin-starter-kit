<?php

namespace App\Platform\Realtime;

use App\Models\User;
use Carbon\CarbonInterface;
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

    public static function teamChannel(string $teamId): string
    {
        return 'teams.'.$teamId.'.directory.presence';
    }

    /**
     * @param  iterable<User>  $members
     * @return array<string, array{id: string, presence: array{state: 'online'|'idle'|'offline', expires_at: string}|null, last_seen_at: string|null}>
     */
    public function entries(iterable $members): array
    {
        $members = collect($members)->keyBy('id');
        $states = $this->snapshot($members
            ->reject(static fn (User $member): bool => $member->is_disabled || $member->requires_setup)
            ->keys()->all());

        return $members->map(static function (User $member) use ($states): array {
            $lastSeen = $member->getAttribute('last_seen_at');

            return [
                'id' => $member->id,
                'presence' => $states[$member->id] ?? null,
                'last_seen_at' => $lastSeen instanceof CarbonInterface ? $lastSeen->toISOString() : null,
            ];
        })->all();
    }

    public static function available(Request $request): bool
    {
        $store = config('cache.default');

        return config('realtime.directory_presence') === true
            && is_string($store)
            && in_array(config("cache.stores.{$store}.driver"), ['database', 'redis'], true)
            && ReverbTransport::capability($request) !== null;
    }

    /** @return array{observed_at: int, state_changed: bool}|null */
    public function renew(string $account, string $sessionId, string $tabId, bool $active): ?array
    {
        $key = self::key($account);
        $tab = hash('sha256', $sessionId.'|'.$tabId);
        try {
            return Cache::lock($key.':lock', 5)->block(1, static function () use ($key, $tab, $active): ?array {
                $now = now()->timestamp;
                $entries = Cache::get($key, []);
                $before = self::status($entries, $now);
                $entries = array_filter($entries, static fn (array $entry) => $entry['until'] > $now);
                if (! isset($entries[$tab]) && count($entries) >= 12) {
                    return null;
                }
                $entries[$tab] = ['active' => $active, 'until' => $now + self::LEASE_SECONDS];

                if (! Cache::put($key, $entries, self::OBSERVATION_SECONDS)) {
                    return null;
                }

                return [
                    'observed_at' => $now,
                    'state_changed' => ($before['state'] ?? null) !== (self::status($entries, $now)['state'] ?? null),
                ];
            });
        } catch (LockTimeoutException) {
            abort(503, 'Presence is temporarily unavailable.');
        }
    }

    public function recordLastSeen(string $account, int $observedAt): void
    {
        try {
            if (! Cache::add(self::key($account).':last-seen', true, 60)) {
                return;
            }

            $observed = Carbon::createFromTimestampUTC($observedAt);
            $threshold = $observed->copy()->subMinute();
            User::query()->toBase()->where('id', $account)->where('is_disabled', false)->where('requires_setup', false)
                ->where(fn ($query) => $query->whereNull('last_seen_at')->orWhere('last_seen_at', '<=', $threshold))
                ->update(['last_seen_at' => $observed]);
        } catch (\Exception $exception) {
            // Last seen is supplemental; an accepted live lease remains usable.
            report($exception);
        }
    }

    /** @param list<string> $accounts
     * @return array<string, array{state: 'online'|'idle'|'offline', expires_at: string}>
     */
    public function snapshot(array $accounts): array
    {
        $entries = Cache::many(array_map(self::key(...), $accounts));
        $now = now()->timestamp;
        $statuses = [];
        foreach ($accounts as $account) {
            $leases = $entries[self::key($account)] ?? null;
            if (is_array($leases) && ($status = self::status($leases, $now)) !== null) {
                $statuses[$account] = [
                    'state' => $status['state'],
                    'expires_at' => Carbon::createFromTimestampUTC($status['until'])->toIso8601String(),
                ];
            }
        }

        return $statuses;
    }

    /** @return array{state: 'online'|'idle'|'offline', until: int}|null */
    private static function status(array $leases, int $now): ?array
    {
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
        if ($last === 0) {
            return null;
        }

        $until = $active ?: ($live ?: ($last - self::LEASE_SECONDS + self::OBSERVATION_SECONDS));

        return $until > $now ? [
            'state' => $active ? 'online' : ($live ? 'idle' : 'offline'),
            'until' => $until,
        ] : null;
    }

    private static function key(string $account): string
    {
        return 'directory-presence:account:'.$account;
    }
}
