<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

final class ReadAccessCatalog
{
    public function __invoke(): JsonResponse
    {
        $roles = ['admin' => true, 'member' => false];
        $catalog = [];

        foreach ($roles as $role => $isAdmin) {
            $account = (new User)->forceFill(['is_admin' => $isAdmin, 'is_disabled' => false]);
            $access = Gate::forUser($account)->allows('access-admin');

            $catalog[] = [
                'role' => $role,
                'sign_in' => true,
                'portal_access' => $access,
            ];
        }

        return response()->json(['data' => $catalog]);
    }
}
