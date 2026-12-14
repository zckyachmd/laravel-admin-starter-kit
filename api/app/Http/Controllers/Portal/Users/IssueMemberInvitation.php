<?php

namespace App\Http\Controllers\Portal\Users;

use App\Actions\Auth\MemberInvitations;
use App\Actions\Auth\SendMemberInvitation;
use App\Http\Requests\Portal\Users\IssueMemberInvitationRequest;
use Illuminate\Http\JsonResponse;

final class IssueMemberInvitation
{
    public function __invoke(
        IssueMemberInvitationRequest $request,
        MemberInvitations $invitations,
        SendMemberInvitation $send,
        string $user,
    ): JsonResponse {
        $targetId = filter_var($user, FILTER_VALIDATE_INT);
        abort_if($targetId === false, 404);

        return response()->json([
            'data' => $invitations->issue($request->user()->id, $targetId, $request->validated('channel'), $send),
        ], 201);
    }
}
