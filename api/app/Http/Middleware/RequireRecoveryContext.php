<?php

namespace App\Http\Middleware;

use App\Jobs\Auth\DeliverPasswordRecovery;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\ConfigurationUrlParser;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

class RequireRecoveryContext
{
    public static function preview(): bool
    {
        return config('auth.recovery.enabled') === true
            && config('auth.recovery.delivery') === 'local_log'
            && app()->environment('local', 'testing');
    }

    public static function configured(): bool
    {
        return config('auth.recovery.enabled') === true
            && config('auth.recovery.delivery') === 'configured_mail'
            && config('app.debug') === false
            && config('session.secure') === true
            && self::canonicalHttpsOrigin()
            && self::deliveryMailer() !== null
            && self::deliveryQueue() !== null;
    }

    public static function enabled(): bool
    {
        return self::preview() || self::configured();
    }

    public static function availableFor(Request $request): bool
    {
        $origin = config('app.url');
        if (! self::enabled() || config('app.debug') !== false || $request->getSchemeAndHttpHost() !== $origin) {
            return false;
        }

        if (! self::preview()) {
            return $request->isSecure();
        }

        if (preg_match('~\Ahttps?://(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?\z~D', $origin) !== 1
            || ! in_array($request->ip(), ['127.0.0.1', '::1'], true)) {
            return false;
        }

        $connection = (new User)->getConnection();
        $database = $connection->getDatabaseName();

        return match ($connection->getDriverName()) {
            'sqlite' => str_ends_with($database, '.recovery-preview.sqlite')
                || ($database === ':memory:' && app()->runningUnitTests()),
            'mysql' => str_ends_with($database, '_recovery_preview'),
            default => false,
        };
    }

    public static function deliveryMailer(): ?string
    {
        $name = config('auth.recovery.mailer');
        if (! is_string($name) || preg_match('/\A[a-zA-Z0-9_-]+\z/', $name) !== 1) {
            return null;
        }

        // Laravel's legacy global driver can override even an explicitly named mailer.
        if (config('mail.driver')) {
            return null;
        }

        $mailer = config('mail.mailers.'.$name);
        if (! is_array($mailer)) {
            return null;
        }

        $transport = $mailer['transport'] ?? null;
        if (isset($mailer['url'])) {
            if (! is_string($mailer['url'])) {
                return null;
            }

            try {
                $transport = (new ConfigurationUrlParser)->parseConfiguration($mailer)['driver'] ?? null;
            } catch (InvalidArgumentException) {
                return null;
            }
        }

        return in_array($transport, ['smtp', 'ses', 'ses-v2', 'postmark', 'mailgun', 'resend'], true)
            ? $name
            : null;
    }

    public static function deliveryQueue(): ?string
    {
        $name = config('auth.recovery.queue_connection');
        if (! is_string($name) || preg_match('/\A[a-zA-Z0-9_-]+\z/', $name) !== 1) {
            return null;
        }

        $connection = config('queue.connections.'.$name);

        return is_array($connection) && ($connection['driver'] ?? null) === 'database'
            && (int) ($connection['retry_after'] ?? 0) > DeliverPasswordRecovery::TIMEOUT
            ? $name
            : null;
    }

    private static function canonicalHttpsOrigin(): bool
    {
        $origin = config('app.url');
        if (! is_string($origin) || filter_var($origin, FILTER_VALIDATE_URL) === false) {
            return false;
        }

        $host = parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);

        return is_string($host) && str_contains($host, '.')
            && filter_var($host, FILTER_VALIDATE_IP) === false
            && filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) !== false
            && ($port === null || ($port > 0 && $port !== 443))
            && $origin === 'https://'.strtolower($host).($port === null ? '' : ':'.$port);
    }

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(self::availableFor($request), 404);

        if ($request->isMethod('POST')) {
            abort_unless($request->header('Origin') === config('app.url'), 403);
            abort_if($request->user() !== null, 409, __('auth.session_active'));
            abort_unless($request->isJson(), 422);
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'private, no-store');
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
