<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReadAccountPreferences extends Controller
{
    public function __invoke(Request $request, GetAccountPreferences $preferences): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        abort_unless($request->header('X-Expected-Account') === (string) $user->id, 409);

        return response()->json(['data' => $preferences($user)]);
    }
}
