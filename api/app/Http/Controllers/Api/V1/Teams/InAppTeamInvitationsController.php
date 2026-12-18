<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Actions\Teams\InvitationAvailability;
use App\Actions\Teams\ManageTeamInvitations;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final readonly class InAppTeamInvitationsController
{
    public function __construct(private ManageTeamInvitations $invitations) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->invitations->listInApp($this->recipient($request))]);
    }

    public function show(Request $request, string $invitation): JsonResponse
    {
        return response()->json(['data' => $this->invitations->readInApp($this->recipient($request), $invitation)]);
    }

    public function decide(Request $request, string $invitation, string $decision): Response
    {
        $actor = $this->recipient($request);
        abort_unless($request->header('Origin') === $request->getSchemeAndHttpHost(), 403);
        $this->invitations->decideInApp($actor, $invitation, TraceApiRequest::requestId($request), $decision === 'accept');

        return response()->noContent();
    }

    private function recipient(Request $request): User
    {
        abort_unless(InvitationAvailability::availableFor($request), 404);
        $actor = $request->user('web');
        abort_unless($actor instanceof User, 401);
        abort_if($request->session()->has('login.id') || $actor->is_disabled || $actor->requires_setup, 403);

        return $actor;
    }
}
