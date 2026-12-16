<?php

namespace App\Platform\Mail;

use Illuminate\Support\ConfigurationUrlParser;
use InvalidArgumentException;

final class ConfiguredMailer
{
    public static function mailer(): ?string
    {
        $name = config('mail.default');

        // A legacy global setting can override even an explicitly named mailer.
        if (config('mail.driver') !== null || ! is_string($name) || preg_match('/\A[a-zA-Z0-9_-]+\z/D', $name) !== 1) {
            return null;
        }

        $mailer = config('mail.mailers.'.$name);
        if (! is_array($mailer)) {
            return null;
        }

        $transport = $mailer['transport'] ?? null;
        if (isset($mailer['url'])) {
            $url = $mailer['url'];
            $parts = is_string($url) && preg_match('/[\x00-\x20\x7f]/', $url) === 0 ? parse_url($url) : false;
            if (! is_array($parts) || ($parts['scheme'] ?? null) !== 'smtp' || ! isset($parts['host'])
                || ! in_array($parts['path'] ?? '', ['', '/'], true) || isset($parts['fragment'])) {
                return null;
            }

            try {
                // Use the same host, port, scheme and driver precedence as Laravel.
                $mailer = (new ConfigurationUrlParser)->parseConfiguration($mailer);
            } catch (InvalidArgumentException) {
                return null;
            }
            $transport = $mailer['driver'] ?? null;
            if ($transport !== 'smtp') {
                return null;
            }
        }

        return match ($transport) {
            'smtp' => self::validSmtp($mailer) ? $name : null,
            'postmark' => self::configuredSecret($mailer['token'] ?? $mailer['key']
                ?? config('services.postmark.token') ?? config('services.postmark.key')) ? $name : null,
            'resend' => self::configuredSecret($mailer['key'] ?? config('services.resend.key')) ? $name : null,
            'mailgun' => self::validMailgun(isset($mailer['secret']) ? $mailer : config('services.mailgun')) ? $name : null,
            'ses', 'ses-v2' => $name, // SES may use a workload role instead of explicit keys.
            default => null,
        };
    }

    /** @param array<string, mixed> $mailer */
    private static function validSmtp(array $mailer): bool
    {
        $host = $mailer['host'] ?? null;
        $port = $mailer['port'] ?? null;
        $ip = is_string($host) && str_starts_with($host, '[') && str_ends_with($host, ']') ? substr($host, 1, -1) : $host;

        return is_string($host)
            && (filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) !== false
                || filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false)
            && (is_string($port) || is_int($port))
            && filter_var($port, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]) !== false
            && in_array($mailer['scheme'] ?? null, [null, '', 'smtp', 'smtps'], true);
    }

    private static function validMailgun(mixed $config): bool
    {
        return is_array($config) && self::configuredSecret($config['secret'] ?? null)
            && self::configuredSecret($config['domain'] ?? null)
            && in_array($config['scheme'] ?? 'https', ['https', 'api'], true);
    }

    private static function configuredSecret(mixed $value): bool
    {
        return is_string($value) && trim($value) !== '';
    }
}
