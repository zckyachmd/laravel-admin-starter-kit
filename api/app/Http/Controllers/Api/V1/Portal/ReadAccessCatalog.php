<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Auth\Access\PortalPermissions;
use Illuminate\Http\JsonResponse;

final class ReadAccessCatalog
{
    public function __invoke(): JsonResponse
    {
        $roles = ['admin' => true, 'member' => false];
        $catalog = [];

        foreach ($roles as $role => $isAdmin) {
            $access = $isAdmin && app(PortalPermissions::class)->adminRoleHasPortalAccess();

            $catalog[] = [
                'role' => $role,
                'sign_in' => true,
                'portal_access' => $access,
            ];
        }

        return response()->json(['data' => $catalog]);
    }
}
