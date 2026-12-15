<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Portal Page Prefix
    |--------------------------------------------------------------------------
    |
    | This controls portal page URLs such as /portal/users. It does not
    | change public page URLs or the /api/v1 endpoints.
    |
    */

    'prefix' => env('PORTAL_PREFIX', 'portal'),

    // Deployment ceilings. A Portal setting can pause an allowed feature, never enable a blocked one.
    'role_definitions_allowed' => env('PORTAL_ROLE_DEFINITIONS_ENABLED', false),
    'role_assignments_allowed' => env('PORTAL_ROLE_ASSIGNMENTS_ENABLED', false),
];
