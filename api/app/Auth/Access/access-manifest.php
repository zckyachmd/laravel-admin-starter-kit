<?php

// Add new portal permission names here. Admin gets the whole list.
$permissions = [
    'portal.access',
    'account.manage-own',
    'users.read',
    'users.export',
    'users.import',
    'users.change-member-status',
    'users.invite-member',
    'access.read',
    'activity.read',
    'diagnostics.read',
];

return [
    'permissions' => $permissions,
    'roles' => [
        'admin' => $permissions,
        'member' => [],
    ],
];
