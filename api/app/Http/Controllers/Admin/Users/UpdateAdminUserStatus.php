<?php

namespace App\Http\Controllers\Admin\Users;

use App\Actions\Admin\Users\ChangeUserStatus;
use App\Http\Requests\Admin\Users\UpdateAdminUserStatusRequest;
use Illuminate\Http\JsonResponse;

class UpdateAdminUserStatus
{
    public function __invoke(UpdateAdminUserStatusRequest $request, ChangeUserStatus $changeStatus, string $user): JsonResponse
    {
        $targetId = filter_var($user, FILTER_VALIDATE_INT);
        abort_if($targetId === false, 404);

        $target = $changeStatus->handle($request->user()->id, $targetId, $request->validated('status.is_disabled'));

        return response()->json(['data' => [
            'id' => $target->id,
            'name' => $target->name,
            'email' => $target->email,
            'is_admin' => $target->is_admin,
            'is_disabled' => $target->is_disabled,
        ]]);
    }
}
