<?php

return [
    'enabled' => env('AUTH_PASSKEY_ENABLED', false),
    'sign_in' => env('AUTH_PASSKEY_SIGN_IN_ENABLED', false),
    'origin' => env('AUTH_PASSKEY_ORIGIN'),
    'rp_id' => env('AUTH_PASSKEY_RP_ID'),
    'user_handle_secret' => env('AUTH_PASSKEY_USER_HANDLE_SECRET'),
];
