<?php

namespace App\Platform\Auth;

use App\Platform\Settings\InstanceSettings;
use Illuminate\Support\ConfigurationUrlParser;
use InvalidArgumentException;

final class InvitationAvailability
{
    public static function preview(): bool
    {
        return config('auth.invitations.local_preview') === true && app()->environment('local', 'testing');
    }

    public static function enabled(): bool
    {
        return self::preview()
            || (self::deliveryMailer() !== null && self::canonicalHttpsOrigin());
    }

    public static function issuingEnabled(): bool
    {
        return self::enabled() && InstanceSettings::values()['member_invitations'];
    }

    public static function deliveryMailer(): ?string
    {
        // Laravel's legacy global driver takes precedence over named configuration.
        if (config('mail.driver')) {
            return null;
        }

        $override = config('auth.invitations.mailer');
        $name = $override ?? config('mail.default');
        if (! is_string($name) || $name === '' || str_contains($name, '.')) {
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
                // Apply the same URL precedence and driver resolution as Laravel's MailManager.
                $mailer = (new ConfigurationUrlParser)->parseConfiguration($mailer);
            } catch (InvalidArgumentException) {
                return null;
            }
            $transport = $mailer['driver'] ?? null;
        }

        if ($transport !== 'smtp') {
            return $override !== null && in_array($transport, ['ses', 'ses-v2', 'postmark', 'mailgun', 'resend'], true)
                ? $name : null;
        }

        $host = $mailer['host'] ?? null;
        $port = $mailer['port'] ?? null;
        $scheme = $mailer['scheme'] ?? null;
        if (! is_string($host) || $host === '' || preg_match('/\s/u', $host) !== 0
            || filter_var($port, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]) === false
            || ! in_array($scheme, [null, '', 'smtp', 'smtps'], true)) {
            return null;
        }

        return $name;
    }

    private static function canonicalHttpsOrigin(): bool
    {
        $origin = config('app.url');
        if (! is_string($origin) || filter_var($origin, FILTER_VALIDATE_URL) === false) {
            return false;
        }

        $host = parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);

        // Deployment requires a DNS host; reject URLs with path, query, userinfo, or fragments.
        return is_string($host)
            && str_contains($host, '.')
            && filter_var($host, FILTER_VALIDATE_IP) === false
            && $origin === 'https://'.strtolower($host).($port === null ? '' : ':'.$port);
    }
}
