<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Portal Page Prefix
    |--------------------------------------------------------------------------
    |
    | This controls protected page URLs such as /admin/users. It does not
    | change the sign-in page, dashboard, or the /api/v1 endpoints.
    |
    */

    'prefix' => env('PORTAL_PREFIX', 'admin'),
];
