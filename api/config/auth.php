<?php

use App\Models\User;

return [
    // Mailbox proof does not change the login email until the signed-in owner confirms the link.
    'account_email' => [
        'enabled' => env('ACCOUNT_EMAIL_VERIFICATION_ENABLED', false),
        'mailer' => env('ACCOUNT_EMAIL_VERIFICATION_MAILER'),
    ],

    // Recovery is opt-in and separate from Laravel's password broker settings below.
    'recovery' => [
        'enabled' => env('ACCOUNT_PASSWORD_RECOVERY_ENABLED', false),
        'delivery' => env('ACCOUNT_PASSWORD_RECOVERY_DELIVERY', 'none'),
        'mailer' => env('ACCOUNT_PASSWORD_RECOVERY_MAILER'),
        'queue_connection' => env('ACCOUNT_PASSWORD_RECOVERY_QUEUE_CONNECTION', 'database'),
    ],

    'team_invitations' => [
        // Default to the application's SMTP mailer; this optional override selects a named sender.
        'mailer' => env('TEAM_INVITATIONS_MAILER'),
        'local_preview' => env('TEAM_INVITATIONS_LOCAL_PREVIEW', false),
    ],

    // Local previews and deployed account changes have separate availability gates.
    'totp' => [
        'local_enrollment' => env('AUTH_LOCAL_TOTP', false),
        'local_recovery_codes' => env('AUTH_LOCAL_TOTP_RECOVERY_CODES', false),
        'enrollment' => env('AUTH_TOTP_ENROLLMENT', false),
        'backup_codes' => env('AUTH_TOTP_BACKUP_CODES', false),
    ],

    // Application passkey controls; vendor package configuration is separate.
    'passkeys' => [
        'enabled' => env('AUTH_PASSKEY_ENABLED', false),
        'sign_in' => env('AUTH_PASSKEY_SIGN_IN_ENABLED', false),
        'origin' => env('AUTH_PASSKEY_ORIGIN'),
        'rp_id' => env('AUTH_PASSKEY_RP_ID'),
        'user_handle_secret' => env('AUTH_PASSKEY_USER_HANDLE_SECRET'),
    ],

    // Deployment ceilings; Instance Settings can pause a feature, not override a denied ceiling.
    'access' => [
        'team_workspace_enabled' => env('TEAM_WORKSPACE_ENABLED', false),
        'team_member_admission_allowed' => env('TEAM_MEMBER_ADMISSION_ENABLED', false),
        'team_requests_allowed' => env('TEAM_ACCESS_REQUESTS_ENABLED', false),
        'role_definitions_allowed' => env('PORTAL_ROLE_DEFINITIONS_ENABLED', false),
        'role_assignments_allowed' => env('PORTAL_ROLE_ASSIGNMENTS_ENABLED', false),
    ],

    /*
    |--------------------------------------------------------------------------
    | Authentication Defaults
    |--------------------------------------------------------------------------
    |
    | This option defines the default authentication "guard" and password
    | reset "broker" for your application. You may change these values
    | as required, but they're a perfect start for most applications.
    |
    */

    'defaults' => [
        'guard' => env('AUTH_GUARD', 'web'),
        'passwords' => env('AUTH_PASSWORD_BROKER', 'users'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Authentication Guards
    |--------------------------------------------------------------------------
    |
    | Next, you may define every authentication guard for your application.
    | Of course, a great default configuration has been defined for you
    | which utilizes session storage plus the Eloquent user provider.
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | Supported: "session"
    |
    */

    'guards' => [
        'web' => [
            'driver' => 'session',
            'provider' => 'users',
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | User Providers
    |--------------------------------------------------------------------------
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | If you have multiple user tables or models you may configure multiple
    | providers to represent the model / table. These providers may then
    | be assigned to any extra authentication guards you have defined.
    |
    | Supported: "database", "eloquent"
    |
    */

    'providers' => [
        'users' => [
            'driver' => 'enabled-users',
            'model' => env('AUTH_MODEL', User::class),
        ],

        // 'users' => [
        //     'driver' => 'database',
        //     'table' => 'users',
        // ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Resetting Passwords
    |--------------------------------------------------------------------------
    |
    | These configuration options specify the behavior of Laravel's password
    | reset functionality, including the table utilized for token storage
    | and the user provider that is invoked to actually retrieve users.
    |
    | The expiry time is the number of minutes that each reset token will be
    | considered valid. This security feature keeps tokens short-lived so
    | they have less time to be guessed. You may change this as needed.
    |
    | The throttle setting is the number of seconds a user must wait before
    | generating more password reset tokens. This prevents the user from
    | quickly generating a very large amount of password reset tokens.
    |
    */

    'passwords' => [
        'users' => [
            'provider' => 'users',
            'table' => env('AUTH_PASSWORD_RESET_TOKEN_TABLE', 'password_reset_tokens'),
            'expire' => 60,
            'throttle' => 60,
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Password Confirmation Timeout
    |--------------------------------------------------------------------------
    |
    | Here you may define the number of seconds before a password confirmation
    | window expires and users are asked to re-enter their password via the
    | confirmation screen. By default, the timeout lasts for three hours.
    |
    */

    'password_timeout' => env('AUTH_PASSWORD_TIMEOUT', 10800),

];
