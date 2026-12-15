<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\UpdateAccountPreferencesRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class UpdateAccountPreferences extends Controller
{
    public function __invoke(UpdateAccountPreferencesRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $preferences = $request->safe()->only(['preferences'])['preferences'];

        DB::table('account_preferences')->upsert(
            ['user_id' => $user->id, 'locale' => $preferences['locale'], 'theme' => $preferences['theme']],
            ['user_id'],
            ['locale', 'theme'],
        );

        return response()->json(['data' => $preferences]);
    }
}
