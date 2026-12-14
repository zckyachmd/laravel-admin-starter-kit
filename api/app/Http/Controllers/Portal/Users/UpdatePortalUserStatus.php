<?php

namespace App\Http\Controllers\Portal\Users;

use App\Actions\Portal\Users\ChangeUserStatus;
use App\Http\Requests\Portal\Users\UpdatePortalUserStatusRequest;
use Illuminate\Http\JsonResponse;

class UpdatePortalUserStatus
{
    public function __invoke(UpdatePortalUserStatusRequest $request, ChangeUserStatus $changeStatus, string $user): JsonResponse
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
