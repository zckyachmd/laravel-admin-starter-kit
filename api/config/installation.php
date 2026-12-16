<?php

return [
    // Non-secret defaults for the first administrator prompt. Never put a password in configuration.
    // INSTALL_ADMIN_NAME: the first administrator's display name; empty leaves the prompt unset.
    'admin_name' => env('INSTALL_ADMIN_NAME', ''),
    // INSTALL_ADMIN_USERNAME: optional first administrator sign-in alias; empty leaves it unset.
    'admin_username' => env('INSTALL_ADMIN_USERNAME', ''),
    // INSTALL_ADMIN_EMAIL: the first administrator's mailbox; empty leaves the prompt unset.
    'admin_email' => env('INSTALL_ADMIN_EMAIL', ''),

    // INSTALL_DEFAULT_TEAM_NAME: display name for the first team in Teams mode; never renames an existing team.
    // The reserved slug stays "default".
    'default_team_name' => env('INSTALL_DEFAULT_TEAM_NAME', 'Default team'),
];
