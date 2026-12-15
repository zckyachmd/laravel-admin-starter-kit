<?php

return [
    'enabled' => (bool) env('WEB_PUSH_ENABLED', false),
    'public_key' => env('WEB_PUSH_VAPID_PUBLIC_KEY'),
    'private_key' => env('WEB_PUSH_VAPID_PRIVATE_KEY'),
    'subject' => env('WEB_PUSH_VAPID_SUBJECT'),
];
