<?php

return [
    // WEB_PUSH_ENABLED: opt in after configuring all VAPID values and an asynchronous queue.
    // Does not override a user's push preference or a device's permission.
    'enabled' => (bool) env('WEB_PUSH_ENABLED', false),
    // WEB_PUSH_VAPID_PUBLIC_KEY: URL-safe base64 public key used by device registrations.
    'public_key' => env('WEB_PUSH_VAPID_PUBLIC_KEY'),
    // WEB_PUSH_VAPID_PRIVATE_KEY: matching private key in the secret store; rotating the pair requires new subscriptions.
    'private_key' => env('WEB_PUSH_VAPID_PRIVATE_KEY'),
    // WEB_PUSH_VAPID_SUBJECT: operational mailto: address or HTTPS contact URL; never use a placeholder in deployment.
    'subject' => env('WEB_PUSH_VAPID_SUBJECT'),
];
