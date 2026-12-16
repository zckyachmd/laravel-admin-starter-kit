<?php

namespace App\Actions\Account;

use App\Jobs\Auth\DeliverAccountEmailVerification;
use App\Platform\Mail\ConfiguredMailer;
use Illuminate\Http\Request;

final class AccountEmailAvailability
{
    public static function deliveryMailer(Request $request): ?string
    {
        return $request->isSecure() && $request->getSchemeAndHttpHost() === config('app.url')
            ? self::configuredMailer() : null;
    }

    public static function configuredMailer(): ?string
    {
        $origin = config('app.url');

        if (config('auth.account_email.enabled') !== true || config('app.debug') !== false
            || config('session.secure') !== true || ! is_string($origin)
            || preg_match('~\Ahttps://[a-z0-9.-]+(?::[0-9]{1,5})?\z~D', $origin) !== 1) {
            return null;
        }

        return ConfiguredMailer::mailer();
    }

    public static function queueConnection(): ?string
    {
        $name = config('queue.default');
        if (! is_string($name)) {
            return null;
        }

        $queue = config('queue.connections.'.$name);
        if (! is_array($queue) || ($queue['driver'] ?? null) !== 'database'
            || (int) ($queue['retry_after'] ?? 0) <= DeliverAccountEmailVerification::TIMEOUT
            || ($queue['connection'] ?? config('database.default')) !== config('database.default')) {
            return null;
        }

        return $name;
    }
}
