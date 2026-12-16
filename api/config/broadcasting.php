<?php

return [
    // No implicit broadcasting transport. Realtime jobs choose the named connection after capability checks.
    'default' => 'null',

    'connections' => [
        'null' => ['driver' => 'null'],
        'reverb' => [
            'driver' => 'reverb',
            // REVERB_APP_KEY: public browser application key (16–64 URL-safe characters).
            'key' => env('REVERB_APP_KEY'),
            // REVERB_APP_SECRET: private signing secret (at least 32 characters); never expose to clients or logs.
            'secret' => env('REVERB_APP_SECRET'),
            // REVERB_APP_ID: identifier (1–64 URL-safe characters); match the Reverb app configuration.
            'app_id' => env('REVERB_APP_ID'),
            'options' => [
                // REVERB_HOST: private PHP-to-Reverb host or container service name; not the public browser origin.
                'host' => env('REVERB_HOST', '127.0.0.1'),
                // REVERB_SERVER_PORT: private listener port. The public upgrade stays /realtime via HTTPS.
                'port' => (int) env('REVERB_SERVER_PORT', 18080),
                // Publishing stays on the private network; external TLS terminates at the HTTPS edge.
                'scheme' => 'http',
                'useTLS' => false,
            ],
            // Connection/total publish timeouts in seconds; do not send through an inherited proxy.
            'client_options' => ['connect_timeout' => 2, 'timeout' => 4, 'proxy' => ''],
        ],
    ],
];
