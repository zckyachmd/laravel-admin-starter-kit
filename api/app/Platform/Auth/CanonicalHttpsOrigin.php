<?php

namespace App\Platform\Auth;

final class CanonicalHttpsOrigin
{
    /** @return array{host: string, port: ?int}|null */
    public static function parseDns(mixed $origin): ?array
    {
        if (! is_string($origin) || filter_var($origin, FILTER_VALIDATE_URL) === false) {
            return null;
        }

        $host = parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);
        if (! is_string($host) || ! str_contains($host, '.') || filter_var($host, FILTER_VALIDATE_IP) !== false
            || ($port !== null && ! is_int($port)) || $origin !== 'https://'.strtolower($host).($port === null ? '' : ':'.$port)) {
            return null;
        }

        return ['host' => $host, 'port' => $port];
    }
}
