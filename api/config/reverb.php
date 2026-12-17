<?php

return [
    // Loopback by default; the production overlay binds to its private network.
    // Only the browser upgrade route is proxied.
    'default' => 'reverb',
    'servers' => [
        'reverb' => [
            // REVERB_SERVER_HOST: listener bind address; widen loopback only on an isolated container network.
            'host' => env('REVERB_SERVER_HOST', '127.0.0.1'),
            // REVERB_SERVER_PORT: private listener port, shared with the publisher's settings.
            'port' => (int) env('REVERB_SERVER_PORT', 18080),
            // No internal path, hostname restriction, or TLS override; the HTTPS edge owns the public path and TLS.
            'path' => '',
            'hostname' => null,
            'options' => ['tls' => []],
            // Maximum incoming HTTP request size in bytes; keep private publishing requests bounded.
            'max_request_size' => 10_000,
            // Single Reverb server baseline; Redis scaling is not enabled by this starter configuration.
            'scaling' => ['enabled' => false],
            // Pulse and Telescope ingestion intervals in seconds, when the corresponding packages are configured.
            'pulse_ingest_interval' => 15,
            'telescope_ingest_interval' => 15,
        ],
    ],
    'apps' => [
        // Load the single configured app only when PORTAL_REALTIME_ENABLED is true.
        'provider' => 'config',
        'apps' => env('PORTAL_REALTIME_ENABLED', false) === true ? [[
            // REVERB_APP_KEY, REVERB_APP_SECRET and REVERB_APP_ID must match config/broadcasting.php.
            'key' => env('REVERB_APP_KEY'),
            'secret' => env('REVERB_APP_SECRET'),
            'app_id' => env('REVERB_APP_ID'),
            // APP_URL is the canonical browser origin; Reverb compares the hostname.
            // The HTTPS edge and private authorization endpoints still enforce the exact scheme and port.
            'allowed_origins' => array_values(array_filter([(string) parse_url((string) env('APP_URL', ''), PHP_URL_HOST)])),
            // Ping/activity intervals are seconds; limits below cap connections and message size in bytes.
            'ping_interval' => 60,
            'activity_timeout' => 30,
            'max_connections' => 100,
            'max_message_size' => 2_048,
            // Inbox, session revocation and optional directory presence share one socket.
            'max_channels_per_connection' => env('DIRECTORY_PRESENCE_ENABLED', false) === true ? 3 : 2,
            // Only the trusted publisher may emit events; subscribing does not give clients publish access.
            'accept_client_events_from' => 'none',
            // Bound protocol attempts per connection in a timed window; close sockets that exceed it.
            'rate_limiting' => [
                'enabled' => true,
                'max_attempts' => 30,
                'decay_seconds' => 60,
                'terminate_on_limit' => true,
            ],
        ]] : [],
    ],
];
