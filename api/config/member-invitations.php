<?php

return [
    // Explicit enablement on a canonical HTTPS portal. No email transport is required for copy-link delivery.
    'enabled' => env('ACCOUNT_INVITATIONS_ENABLED', false),

    // Explicit Laravel mailer name, separate from the application's default mailer.
    'mailer' => env('ACCOUNT_INVITATIONS_MAILER'),

    // Loopback-only fictional-account preview. Never use a live transport in this mode.
    'local_preview' => env('MEMBER_INVITATIONS_LOCAL_PREVIEW', false),
];
