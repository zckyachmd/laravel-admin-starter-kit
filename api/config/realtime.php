<?php

return [
    // First-party realtime is a hint; durable state stays in the application database.
    'enabled' => env('PORTAL_REALTIME_ENABLED', false),
    'origin' => env('PORTAL_REALTIME_ORIGIN'),
    // Optional single trusted preview proxy address, not global proxy trust.
    'proxy_ip' => env('PORTAL_REALTIME_PROXY_IP'),
];
