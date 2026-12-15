<?php

use App\Platform\Auth\Access\PortalCapability;

// Permission keys are <resource>.<capability>. These keys persist in Spatie.
return [
    'permissions' => PortalCapability::cases(),

    // Only the reserved Admin may use "complete". It resolves to concrete grants.
    'roles' => [
        'admin' => 'complete',
    ],
];
