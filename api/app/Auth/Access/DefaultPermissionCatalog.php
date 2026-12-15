<?php

namespace App\Auth\Access;

final class DefaultPermissionCatalog implements PermissionCatalogSource
{
    public function definitions(): array
    {
        $permissions = [
            'portal.access', 'account.manage-own', 'users.read', 'users.export',
            'users.import', 'users.change-member-status', 'users.invite-member',
            'access.read', 'activity.read', 'diagnostics.read',
        ];

        return [
            'permissions' => $permissions,
            'roles' => ['admin' => $permissions, 'member' => []],
        ];
    }
}
