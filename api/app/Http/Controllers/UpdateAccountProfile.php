<?php

namespace App\Http\Controllers;

use App\Http\Requests\UpdateAccountProfileRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;

class UpdateAccountProfile extends Controller
{
    public function __invoke(UpdateAccountProfileRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $user->update(['name' => $request->validated('profile.name')]);

        return response()->json(['data' => $user->only(['id', 'name', 'email'])]);
    }
}
