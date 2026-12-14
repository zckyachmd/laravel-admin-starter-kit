<?php

namespace App\Http\Controllers\Auth;

use App\Actions\Auth\MemberInvitations;
use App\Http\Requests\Auth\AcceptMemberInvitationRequest;
use Illuminate\Http\Response;

final class AcceptMemberInvitation
{
    public function __invoke(AcceptMemberInvitationRequest $request, MemberInvitations $invitations): Response
    {
        $invitations->accept($request->validated('token'), $request->validated('password'));

        return response()->noContent();
    }
}
