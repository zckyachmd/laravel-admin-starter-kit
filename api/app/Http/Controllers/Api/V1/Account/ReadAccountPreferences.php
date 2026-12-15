<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReadAccountPreferences extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $preferences = DB::table('account_preferences')
            ->where('user_id', $user->id)
            ->first(['locale', 'theme']);

        return response()->json(['data' => $preferences ?? ['locale' => 'en', 'theme' => 'system']]);
    }
}
