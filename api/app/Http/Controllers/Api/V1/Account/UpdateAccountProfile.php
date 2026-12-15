<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\UpdateDisplayName;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\UpdateAccountProfileRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;

class UpdateAccountProfile extends Controller
{
    public function __invoke(UpdateAccountProfileRequest $request, UpdateDisplayName $update): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $expectedAccount = $request->header('X-Expected-Account');
        abort_if($expectedAccount !== null && $expectedAccount !== (string) $user->getKey(), 409);

        $updated = $update($user, $request->validated('profile.name'));

        return response()->json(['data' => $updated->only(['id', 'name', 'email'])]);
    }
}
