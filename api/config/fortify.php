<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Authentication Guard and Password Broker
    |--------------------------------------------------------------------------
    |
    | The guard is the session guard used by this application's web and API
    | routes. The broker refers to the users entry in config/auth.php; setting
    | the broker does not enable or expose password recovery.
    |
    */

    'guard' => 'web',

    'passwords' => 'users',

    /*
    |--------------------------------------------------------------------------
    | Login Identifier
    |--------------------------------------------------------------------------
    |
    | The identity is the email field. Lowercasing keeps authentication in
    | step with how user email addresses are stored.
    |
    */

    'username' => 'email',

    'email' => 'email',

    'lowercase_usernames' => true,

    /*
    |--------------------------------------------------------------------------
    | Fortify Views
    |--------------------------------------------------------------------------
    |
    | React owns the sign-in screen. The application registers its own routes
    | and uses Fortify for authentication, without rendering Fortify views.
    |
    */

    'views' => false,

    /*
    |--------------------------------------------------------------------------
    | Optional Authentication Features
    |--------------------------------------------------------------------------
    |
    | Start with password sign-in only. Do not enable registration, recovery,
    | MFA, or passkeys here until their application flows have passed review.
    | Unspecified keys inherit the installed Fortify package defaults.
    |
    */

    'features' => [],
];
