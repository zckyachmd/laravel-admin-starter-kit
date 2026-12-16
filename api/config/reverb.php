<?php

return [
    // Loopback by default; the production overlay binds to its private network.
    // Only the browser upgrade route is proxied.
    'default' => 'reverb',
    'servers' => [
        'reverb' => [
            'host' => env('REVERB_SERVER_HOST', '127.0.0.1'),
            'port' => (int) env('REVERB_SERVER_PORT', 18080),
            'path' => '',
            'hostname' => null,
            'options' => ['tls' => []],
            'max_request_size' => 10_000,
            'scaling' => ['enabled' => false],
            'pulse_ingest_interval' => 15,
            'telescope_ingest_interval' => 15,
        ],
    ],
    'apps' => [
        'provider' => 'config',
        'apps' => env('PORTAL_REALTIME_ENABLED', false) === true ? [[
            'key' => env('REVERB_APP_KEY'),
            'secret' => env('REVERB_APP_SECRET'),
            'app_id' => env('REVERB_APP_ID'),
            'allowed_origins' => array_values(array_filter([(string) parse_url((string) env('PORTAL_REALTIME_ORIGIN') ?: env('APP_URL', ''), PHP_URL_HOST)])),
            'ping_interval' => 60,
            'activity_timeout' => 30,
            'max_connections' => 100,
            'max_message_size' => 2_048,
            // Inbox and session revocation share the same authenticated socket.
            'max_channels_per_connection' => 2,
            'accept_client_events_from' => 'none',
            'rate_limiting' => [
                'enabled' => true,
                'max_attempts' => 30,
                'decay_seconds' => 60,
                'terminate_on_limit' => true,
            ],
        ]] : [],
    ],
];
