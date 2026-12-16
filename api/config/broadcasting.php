<?php

return [
    'default' => 'null',

    'connections' => [
        'null' => ['driver' => 'null'],
        'reverb' => [
            'driver' => 'reverb',
            'key' => env('REVERB_APP_KEY'),
            'secret' => env('REVERB_APP_SECRET'),
            'app_id' => env('REVERB_APP_ID'),
            'options' => [
                'host' => env('REVERB_HOST', '127.0.0.1'),
                'port' => (int) env('REVERB_SERVER_PORT', 18080),
                'scheme' => 'http',
                'useTLS' => false,
            ],
            'client_options' => ['connect_timeout' => 2, 'timeout' => 4, 'proxy' => ''],
        ],
    ],
];
