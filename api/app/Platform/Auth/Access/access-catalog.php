<?php

// Permission keys are <resource>.<capability>. These keys persist in Spatie.
return [
    'permissions' => [
        'portal' => ['access'],
        'account' => ['manage-own'],
        'users' => ['read', 'export', 'import', 'change-member-status', 'invite-member'],
        'access' => ['read'],
        'activity' => ['read'],
        'diagnostics' => ['read'],
    ],

    // Only the reserved Admin may use "complete". It resolves to concrete grants.
    'roles' => [
        'admin' => 'complete',
    ],
];
