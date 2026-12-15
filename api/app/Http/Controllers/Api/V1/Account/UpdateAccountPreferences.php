<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\GetAccountPreferences;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\UpdateAccountPreferencesRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class UpdateAccountPreferences extends Controller
{
    public function __invoke(UpdateAccountPreferencesRequest $request, GetAccountPreferences $readPreferences): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $preferences = $request->safe()->only(['preferences'])['preferences'];

        DB::table('account_preferences')->upsert(
            ['user_id' => $user->id] + $preferences,
            ['user_id'],
            array_keys($preferences),
        );

        return response()->json(['data' => $readPreferences($user)]);
    }
}
