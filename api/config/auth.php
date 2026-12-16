<?php

use App\Models\User;

return [
    // Mailbox proof does not change the login email until the signed-in owner confirms the link.
    'account_email' => [
        // ACCOUNT_EMAIL_VERIFICATION_ENABLED: opt in on canonical HTTPS, secure cookies, and debug off.
        'enabled' => env('ACCOUNT_EMAIL_VERIFICATION_ENABLED', false),
        // ACCOUNT_EMAIL_VERIFICATION_MAILER: a named SMTP or supported external mailer; unset disables delivery.
        'mailer' => env('ACCOUNT_EMAIL_VERIFICATION_MAILER'),
    ],

    // Recovery is opt-in and separate from Laravel's password broker settings below.
    'recovery' => [
        // ACCOUNT_PASSWORD_RECOVERY_ENABLED: opt in only after choosing a delivery mode.
        'enabled' => env('ACCOUNT_PASSWORD_RECOVERY_ENABLED', false),
        // ACCOUNT_PASSWORD_RECOVERY_DELIVERY: none, local_log (local/testing), or configured_mail (production-capable HTTPS).
        'delivery' => env('ACCOUNT_PASSWORD_RECOVERY_DELIVERY', 'none'),
        // ACCOUNT_PASSWORD_RECOVERY_MAILER: a named external mailer for configured_mail; never log reset links in production.
        'mailer' => env('ACCOUNT_PASSWORD_RECOVERY_MAILER'),
        // ACCOUNT_PASSWORD_RECOVERY_QUEUE_CONNECTION: database-backed connection for encrypted recovery jobs; supervise its worker.
        'queue_connection' => env('ACCOUNT_PASSWORD_RECOVERY_QUEUE_CONNECTION', 'database'),
    ],

    'team_invitations' => [
        // Default to the application's SMTP mailer; this optional override selects a named sender.
        // TEAM_INVITATIONS_MAILER: unset uses the default SMTP mailer; an explicit name can select another supported transport.
        'mailer' => env('TEAM_INVITATIONS_MAILER'),
        // TEAM_INVITATIONS_LOCAL_PREVIEW: local/testing loopback only; keeps invite links off external mail.
        'local_preview' => env('TEAM_INVITATIONS_LOCAL_PREVIEW', false),
    ],

    // Local previews and deployed account changes have separate availability gates.
    'totp' => [
        // AUTH_LOCAL_TOTP: local/testing self-service enrollment. Does not change existing sign-in challenges.
        'local_enrollment' => env('AUTH_LOCAL_TOTP', false),
        // AUTH_LOCAL_TOTP_RECOVERY_CODES: local/testing backup-code rotation, limited to loopback.
        'local_recovery_codes' => env('AUTH_LOCAL_TOTP_RECOVERY_CODES', false),
        // AUTH_TOTP_ENROLLMENT: staging/production self-service enrollment and disablement. Also requires backup codes.
        'enrollment' => env('AUTH_TOTP_ENROLLMENT', false),
        // AUTH_TOTP_BACKUP_CODES: staging/production backup-code rotation; secure HTTPS and the shared session lock are required.
        'backup_codes' => env('AUTH_TOTP_BACKUP_CODES', false),
    ],

    // Application passkey controls; vendor package configuration is separate.
    'passkeys' => [
        // AUTH_PASSKEY_ENABLED: opt in to hosted passkey management; origin, RP ID and user-handle secret are required.
        'enabled' => env('AUTH_PASSKEY_ENABLED', false),
        // AUTH_PASSKEY_SIGN_IN_ENABLED: also expose passkey sign-in when management prerequisites are satisfied.
        'sign_in' => env('AUTH_PASSKEY_SIGN_IN_ENABLED', false),
        // AUTH_PASSKEY_ORIGIN: exact APP_URL origin, HTTPS except local/testing HTTP on localhost; no path or trailing slash.
        'origin' => env('AUTH_PASSKEY_ORIGIN'),
        // AUTH_PASSKEY_RP_ID: the origin's lowercase hostname, without a scheme, port or IP literal.
        'rp_id' => env('AUTH_PASSKEY_RP_ID'),
        // AUTH_PASSKEY_USER_HANDLE_SECRET: stable private random secret of at least 32 characters, distinct from APP_KEY.
        'user_handle_secret' => env('AUTH_PASSKEY_USER_HANDLE_SECRET'),
    ],

    // Deployment ceilings; Instance Settings can pause a feature, not override a denied ceiling.
    'access' => [
        // TEAM_WORKSPACE_ENABLED: expose scoped team routes only in an installation configured for Spatie Teams.
        'team_workspace_enabled' => env('TEAM_WORKSPACE_ENABLED', false),
        // TEAM_MEMBER_ADMISSION_ENABLED: expose team invitations and additions; instance settings and policies still apply.
        'team_member_admission_allowed' => env('TEAM_MEMBER_ADMISSION_ENABLED', false),
        // TEAM_ACCESS_REQUESTS_ENABLED: let eligible users request access to teams as well as instance access.
        'team_requests_allowed' => env('TEAM_ACCESS_REQUESTS_ENABLED', false),
        // PORTAL_ROLE_DEFINITIONS_ENABLED: allow managing custom role definitions, subject to instance settings and policies.
        'role_definitions_allowed' => env('PORTAL_ROLE_DEFINITIONS_ENABLED', false),
        // PORTAL_ROLE_ASSIGNMENTS_ENABLED: allow assigning scoped roles, subject to instance settings and policies.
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

    // AUTH_GUARD and AUTH_PASSWORD_BROKER refer to configured keys; Portal recovery expects web and users.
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
            // AUTH_MODEL: fully qualified Authenticatable model; the supported Portal and recovery model is App\Models\User.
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
            // AUTH_PASSWORD_RESET_TOKEN_TABLE: the database broker's token table; configured Portal recovery expects this default.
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

    // AUTH_PASSWORD_TIMEOUT: seconds before Laravel requires another password confirmation.
    'password_timeout' => env('AUTH_PASSWORD_TIMEOUT', 10800),

];
