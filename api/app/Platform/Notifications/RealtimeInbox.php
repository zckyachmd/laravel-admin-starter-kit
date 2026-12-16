<?php

namespace App\Platform\Notifications;

use Illuminate\Http\Request;

final class RealtimeInbox
{
    public const string EVENT = 'inbox.changed';

    public static function channel(int|string $recipient, ?int $teamId = null): string
    {
        return 'portal.inbox.'.$recipient.($teamId === null ? '' : '.team.'.$teamId);
    }

    public static function enabled(): bool
    {
        $driver = config('queue.connections.'.config('queue.default').'.driver');
        $key = config('broadcasting.connections.reverb.key');
        $id = config('broadcasting.connections.reverb.app_id');
        $secret = config('broadcasting.connections.reverb.secret');

        return config('notifications-realtime.enabled') === true
            && config('session.secure') === true
            && in_array($driver, ['database', 'redis', 'sqs', 'beanstalkd'], true)
            && self::origin() !== null
            && is_string($key) && preg_match('/\A[A-Za-z0-9_-]{16,64}\z/', $key) === 1
            && is_string($id) && preg_match('/\A[A-Za-z0-9_-]{1,64}\z/', $id) === 1
            && is_string($secret) && strlen($secret) >= 32;
    }

    /** @return array{key: string, path: '/realtime'}|null */
    public static function capability(Request $request): ?array
    {
        $key = config('broadcasting.connections.reverb.key');

        return self::enabled() && self::requestOrigin($request) === self::origin() && is_string($key)
            ? ['key' => $key, 'path' => '/realtime']
            : null;
    }

    private static function requestOrigin(Request $request): string
    {
        if (! $request->isSecure()) {
            $proxy = config('notifications-realtime.proxy_ip');
            if (is_string($proxy) && filter_var($proxy, FILTER_VALIDATE_IP) !== false
                && $request->server('REMOTE_ADDR') === $proxy
                && $request->headers->all('X-Forwarded-Proto') === ['https']) {
                return 'https://'.$request->getHttpHost();
            }
        }

        return $request->getSchemeAndHttpHost();
    }

    private static function origin(): ?string
    {
        $configured = config('notifications-realtime.origin') ?: config('app.url');

        return is_string($configured) && preg_match('~\Ahttps://[a-z0-9.-]+(?::[1-9][0-9]{0,4})?/?\z~', $configured) === 1
            ? rtrim($configured, '/')
            : null;
    }
}
