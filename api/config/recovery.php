<?php

return [
    'enabled' => env('ACCOUNT_PASSWORD_RECOVERY_ENABLED', false),
    'delivery' => env('ACCOUNT_PASSWORD_RECOVERY_DELIVERY', 'none'),
    'mailer' => env('ACCOUNT_PASSWORD_RECOVERY_MAILER'),
    'queue_connection' => env('ACCOUNT_PASSWORD_RECOVERY_QUEUE_CONNECTION', 'database'),
];
