<?php

return [
    // Realtime is only a hint for a first-party Portal using a durable queue.
    'enabled' => env('PORTAL_REALTIME_ENABLED', false),
    'origin' => env('PORTAL_REALTIME_ORIGIN'),
    // Optional single trusted preview proxy address, not global proxy trust.
    'proxy_ip' => env('PORTAL_REALTIME_PROXY_IP'),
];
