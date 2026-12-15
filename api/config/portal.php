<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Portal Page Prefix
    |--------------------------------------------------------------------------
    |
    | This controls portal page URLs such as /portal/users. It does not
    | change public page URLs or the /api/v1 endpoints. Use the same segment
    | in the web server route. The client reads it from auth/capabilities.
    |
    */

    'prefix' => env('PORTAL_PREFIX', 'portal'),
];
