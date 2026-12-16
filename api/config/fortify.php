<?php

use Laravel\Fortify\Features;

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
    | Fortify uses the canonical email and its existing attempt limit. The
    | API can first resolve a username to that same email. Reset stays email-only.
    |
    */

    'username' => 'email',

    'email' => 'email',

    // Apply Laravel's canonical lowercase transform to the email login field.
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
    | Always enforce a confirmed TOTP factor at sign-in. The separate local
    | enrollment flag controls new enrollments only, not existing factors.
    | Registration, password recovery and passkeys remain disabled.
    | Unspecified keys inherit the installed Fortify package defaults.
    |
    */

    'features' => [Features::twoFactorAuthentication(['confirm' => true])],
];
