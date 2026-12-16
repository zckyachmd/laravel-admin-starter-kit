<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Portal Page Prefix
    |--------------------------------------------------------------------------
    |
    | An empty prefix serves portal pages at /login, /users, and so on. It does not
    | change public page URLs or the /api/v1 endpoints. Use the same segment
    | in the web server route. The client reads it from auth/capabilities.
    |
    */

    // PORTAL_PREFIX: empty or one lowercase segment such as workspace or staff-tools, without slashes.
    'prefix' => env('PORTAL_PREFIX', ''),
];
