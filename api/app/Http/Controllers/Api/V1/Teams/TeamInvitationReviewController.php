<?php

namespace App\Http\Controllers\Api\V1\Teams;

use App\Actions\Teams\ReviewTeamInvitations;
use App\Models\Team;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class TeamInvitationReviewController
{
    public function __construct(private ReviewTeamInvitations $invitations) {}

    public function index(Request $request): JsonResponse
    {
        [$actor, $team] = $this->context($request);
        $filters = $request->validate([
            'status' => ['sometimes', 'in:pending,accepted,declined,revoked,expired'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ]);

        return response()->json($this->invitations->listing($actor, $team->id, $filters['status'] ?? null, (int) ($filters['page'] ?? 1)));
    }

    public function revoke(Request $request): JsonResponse
    {
        [$actor, $team] = $this->context($request);
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        return response()->json(['data' => $this->invitations->revoke($actor->id, $team->id,
            (string) $request->route('invitation'), trim($data['reason']))]);
    }

    /** @return array{User, Team} */
    private function context(Request $request): array
    {
        $actor = $request->user('web');
        $team = $request->attributes->get(Team::class);
        abort_unless($actor instanceof User && $team instanceof Team, 404);
        abort_unless($this->invitations->allowed($actor, $team->id), 403);

        return [$actor, $team];
    }
}
