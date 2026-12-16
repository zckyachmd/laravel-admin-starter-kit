<?php

namespace App\Platform\Realtime;

use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReverbTransport
{
    public static function enabled(): bool
    {
        $driver = config('queue.connections.'.config('queue.default').'.driver');
        $key = config('broadcasting.connections.reverb.key');
        $id = config('broadcasting.connections.reverb.app_id');
        $secret = config('broadcasting.connections.reverb.secret');

        $origin = self::origin();

        return config('realtime.enabled') === true
            && $origin !== null
            && (config('session.secure') === true || str_starts_with($origin, 'http://'))
            && in_array($driver, ['database', 'redis', 'sqs', 'beanstalkd'], true)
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

    /** The caller must validate the socket and authorize the exact domain channel first. */
    public static function signPrivateSubscription(Request $request, BroadcastManager $manager): JsonResponse
    {
        $broadcaster = $manager->connection('reverb');
        abort_unless($broadcaster instanceof PusherBroadcaster, 503);

        return response()->json($broadcaster->validAuthenticationResponse($request, true));
    }

    public static function publishPrivate(BroadcastManager $manager, string $channel, string $event): void
    {
        $manager->connection('reverb')->broadcast([new PrivateChannel($channel)], $event);
    }

    private static function requestOrigin(Request $request): string
    {
        if (! $request->isSecure()) {
            $proxy = config('realtime.proxy_ip');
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
        $configured = config('app.url');

        // Plain WebSockets are only supported on a local loopback dev origin.
        if (app()->environment('local') && is_string($configured)
            && preg_match('~\Ahttp://(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}\z~D', $configured) === 1) {
            $port = (int) parse_url($configured, PHP_URL_PORT);
            if ($port !== 80 && $port <= 65535) {
                return $configured;
            }
        }

        return is_string($configured) && preg_match('~\Ahttps://[a-z0-9.-]+(?::[1-9][0-9]{0,4})?\z~', $configured) === 1
            ? $configured
            : null;
    }
}
