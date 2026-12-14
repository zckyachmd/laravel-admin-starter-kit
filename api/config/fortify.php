<?php

return [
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

    /*
    |--------------------------------------------------------------------------
    | Login Identifier
    |--------------------------------------------------------------------------
    |
    | Fortify uses email as the login identifier. Normalize its case before
    | authentication; the browser submits the same email field for login.
    |
    */

    'lowercase_usernames' => true,
];
