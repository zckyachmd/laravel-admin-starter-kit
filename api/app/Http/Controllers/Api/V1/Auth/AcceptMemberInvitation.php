<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Auth\MemberInvitations;
use App\Http\Requests\V1\Auth\AcceptMemberInvitationRequest;
use Illuminate\Http\Response;

final class AcceptMemberInvitation
{
    public function __invoke(AcceptMemberInvitationRequest $request, MemberInvitations $invitations): Response
    {
        $invitations->accept($request->validated('token'), $request->validated('password'));

        return response()->noContent();
    }
}
