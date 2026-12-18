<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\ChangeUserStatus;
use App\Http\Requests\V1\Users\UpdateUserStatusRequest;
use App\Listeners\TraceApiRequest;
use Illuminate\Http\JsonResponse;

class UpdateUserStatus
{
    public function __invoke(UpdateUserStatusRequest $request, ChangeUserStatus $changeStatus, string $user): JsonResponse
    {
        $targetId = filter_var($user, FILTER_VALIDATE_INT);
        abort_if($targetId === false, 404);

        $target = $changeStatus->handle($request->user()->id, $targetId, $request->validated('status.is_disabled'),
            $request->validated('status.status_revision'), TraceApiRequest::requestId($request),
            $request->validated('status.reason'), $request->validated('status.reason_detail'));

        return response()->json(['data' => [
            'id' => $target->public_id,
            'name' => $target->name,
            'email' => $target->email,
            'is_admin' => $target->is_admin,
            'is_disabled' => $target->is_disabled,
            'status_revision' => $target->status_revision,
        ]]);
    }
}
