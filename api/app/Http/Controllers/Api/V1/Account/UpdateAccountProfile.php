<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\SaveAccountProfile;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\UpdateAccountProfileRequest;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;

class UpdateAccountProfile extends Controller
{
    public function __invoke(UpdateAccountProfileRequest $request, SaveAccountProfile $update): JsonResponse
    {
        /** @var User $user */
        $user = $request->user('web');
        $expectedAccount = $request->header('X-Expected-Account');
        abort_if($expectedAccount !== null && $expectedAccount !== $user->public_id, 409);

        try {
            $updated = $update($user, $request->validated('profile'), TraceApiRequest::requestId($request));
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['profile.username' => [__('validation.unique', ['attribute' => 'username'])]]);
        }

        $data = ['id' => $updated->public_id] + $updated->only(['name', 'email']);
        if ($updated->username !== null) {
            $data['username'] = $updated->username;
        }

        return response()->json(['data' => $data]);
    }
}
