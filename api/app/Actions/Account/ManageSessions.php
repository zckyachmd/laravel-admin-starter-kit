<?php

namespace App\Actions\Account;

use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Platform\Auth\SessionRealtime;
use App\Platform\Notifications\RealtimeInbox;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class ManageSessions
{
    private const PURPOSE = 'account-session-revoke:';

    public function recent(string $userId, string $currentId): array
    {
        return $this->recentQuery($userId)
            ->orderByRaw('CASE WHEN id = ? THEN 0 ELSE 1 END', [$currentId])
            ->orderByDesc('last_activity')
            ->orderBy('id')
            ->limit(50)
            ->get(['id', 'user_agent', 'last_activity'])
            ->map(function (object $session) use ($userId, $currentId): array {
                $current = $session->id === $currentId;

                return [
                    'session_token' => $current ? null : Crypt::encryptString(self::PURPOSE.$userId.':'.$session->id),
                    'device_label' => $this->deviceLabel($session->user_agent),
                    'is_current' => $current,
                    'last_active_at' => Carbon::createFromTimestampUTC($session->last_activity)->toIso8601String(),
                ];
            })->all();
    }

    public function revoke(string $userId, string $currentId, string $token): void
    {
        $query = $this->recentQuery($userId);

        try {
            $selector = Crypt::decryptString($token);
        } catch (DecryptException) {
            abort(404);
        }

        $prefix = self::PURPOSE.$userId.':';
        abort_unless(str_starts_with($selector, $prefix), 404);

        $sessionId = substr($selector, strlen($prefix));
        abort_unless(preg_match('/\A[a-zA-Z0-9]{40}\z/', $sessionId) === 1, 404);
        abort_if($sessionId === $currentId, 409);

        abort_unless($query->where('id', $sessionId)->delete() === 1, 404);

        if (RealtimeInbox::enabled()) {
            try {
                BroadcastSessionRevoked::dispatch(SessionRealtime::channel($sessionId))->afterCommit();
            } catch (\Throwable $error) {
                // Session deletion stays authoritative even when realtime delivery fails.
                report($error);
            }
        }
    }

    private function recentQuery(string $userId): Builder
    {
        abort_unless(config('session.driver') === 'database', 503);

        return DB::connection(config('session.connection'))->table(config('session.table'))
            ->where('user_id', $userId)
            ->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp);
    }

    private function deviceLabel(?string $agent): ?string
    {
        $agent ??= '';

        $browser = match (true) {
            preg_match('/\b(?:Edg|EdgA|EdgiOS|Edge)\//', $agent) === 1 => 'Edge',
            preg_match('/\b(?:OPR|OPiOS|Opera)\//', $agent) === 1 => 'Opera',
            str_contains($agent, 'SamsungBrowser/') => 'Samsung Internet',
            str_contains($agent, 'Firefox/'), str_contains($agent, 'FxiOS/') => 'Firefox',
            str_contains($agent, 'Chrome/'), str_contains($agent, 'CriOS/') => 'Chrome',
            str_contains($agent, 'Version/') && str_contains($agent, 'Safari/') => 'Safari',
            default => null,
        };

        $platform = match (true) {
            str_contains($agent, 'iPhone'), str_contains($agent, 'iPad'), str_contains($agent, 'iPod') => 'iOS',
            str_contains($agent, 'Android') => 'Android',
            str_contains($agent, 'Windows') => 'Windows',
            str_contains($agent, 'CrOS') => 'ChromeOS',
            str_contains($agent, 'Macintosh') => 'macOS',
            str_contains($agent, 'Linux') => 'Linux',
            default => null,
        };

        return $browser !== null && $platform !== null ? "$browser · $platform" : null;
    }
}
