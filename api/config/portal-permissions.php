<?php

use App\Auth\Access\DefaultPermissionCatalog;

return [
    // Replace with an application class implementing PermissionCatalogSource in a derived portal.
    'source' => DefaultPermissionCatalog::class,
];
