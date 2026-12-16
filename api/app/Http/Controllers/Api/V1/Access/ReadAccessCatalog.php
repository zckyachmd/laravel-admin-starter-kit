<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Http\JsonResponse;

final class ReadAccessCatalog
{
    public function __invoke(): JsonResponse
    {
        return response()->json(['data' => [[
            'role' => 'admin',
            'sign_in' => true,
            'portal_access' => app(PortalPermissions::class)->adminRoleHasPortalAccess(),
        ]]]);
    }
}
