<?php

return [
    // First-party realtime is a hint; durable state stays in the application database.
    // PORTAL_REALTIME_ENABLED: enable the private Reverb transport for inbox and session hints. Requires HTTPS,
    // secure sessions, a durable queue, and valid Reverb app credentials; HTTP remains authoritative.
    'enabled' => env('PORTAL_REALTIME_ENABLED', false),
    // PORTAL_REALTIME_ORIGIN: optional exact public HTTPS origin when it differs from APP_URL; no path.
    'origin' => env('PORTAL_REALTIME_ORIGIN'),
    // PORTAL_REALTIME_PROXY_IP: optional literal trusted IPv4/IPv6 address, not global proxy trust.
    // Only one X-Forwarded-Proto: https value is accepted, from that address alone.
    'proxy_ip' => env('PORTAL_REALTIME_PROXY_IP'),
];
