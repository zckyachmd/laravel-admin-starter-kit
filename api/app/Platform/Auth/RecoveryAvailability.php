<?php

namespace App\Platform\Auth;

use App\Jobs\Auth\DeliverPasswordRecovery;
use App\Platform\Mail\ConfiguredMailer;

final class RecoveryAvailability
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

    public static function deliveryMailer(): ?string
    {
        return ConfiguredMailer::mailer();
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
        $parts = CanonicalHttpsOrigin::parseDns(config('app.url'));

        return $parts !== null
            && filter_var($parts['host'], FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) !== false
            && ($parts['port'] === null || ($parts['port'] > 0 && $parts['port'] !== 443));
    }
}
