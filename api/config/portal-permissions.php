<?php

$permissions = [
    'portal.access', 'account.manage-own', 'users.read', 'users.export',
    'users.import', 'users.change-member-status', 'users.invite-member',
    'access.read', 'activity.read', 'diagnostics.read',
];

return [
    'permissions' => $permissions,

    // Derived apps can add named templates without adding any new grant path.
    'roles' => [
        'admin' => $permissions,
        'member' => [],
    ],
];
