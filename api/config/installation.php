<?php

return [
    // Non-secret defaults for the first administrator prompt. Never put a password in configuration.
    'admin_name' => env('INSTALL_ADMIN_NAME', ''),
    'admin_username' => env('INSTALL_ADMIN_USERNAME', ''),
    'admin_email' => env('INSTALL_ADMIN_EMAIL', ''),

    // The initial team's display name only. Its reserved slug stays "default".
    'default_team_name' => env('INSTALL_DEFAULT_TEAM_NAME', 'Default team'),
];
