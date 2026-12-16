<?php

namespace App\Platform\WebPush;

final class WebPushConfiguration
{
    /** @return array{subject: string, publicKey: string, privateKey: string}|null */
    public static function vapid(): ?array
    {
        $subject = config('web-push.subject');
        $public = config('web-push.public_key');
        $private = config('web-push.private_key');

        // A synchronous or fall-back driver must not send during an HTTP request.
        $driver = config('queue.connections.'.config('queue.default').'.driver');
        if (config('web-push.enabled') !== true || ! in_array($driver, ['database', 'redis', 'sqs', 'beanstalkd'], true)
            || ! is_string($subject) || ! self::validSubject($subject)
            || ! is_string($public) || ! self::validKey($public, 65, point: true)
            || ! is_string($private) || ! self::validKey($private, 32)) {
            return null;
        }

        return ['subject' => $subject, 'publicKey' => $public, 'privateKey' => $private];
    }

    private static function validSubject(string $subject): bool
    {
        if (str_starts_with($subject, 'mailto:')) {
            return filter_var(substr($subject, 7), FILTER_VALIDATE_EMAIL) !== false;
        }

        if (! str_starts_with($subject, 'https://') || filter_var($subject, FILTER_VALIDATE_URL) === false) {
            return false;
        }

        return parse_url($subject, PHP_URL_USER) === null && parse_url($subject, PHP_URL_PASS) === null;
    }

    public static function validKey(string $value, int $length, bool $point = false): bool
    {
        if (! preg_match('/\A[A-Za-z0-9_-]+\z/', $value)) {
            return false;
        }
        $decoded = base64_decode(strtr($value, '-_', '+/'), true);
        if ($decoded === false || strlen($decoded) !== $length
            || rtrim(strtr(base64_encode($decoded), '+/', '-_'), '=') !== $value) {
            return false;
        }

        return ! $point || str_starts_with($decoded, "\x04");
    }
}
