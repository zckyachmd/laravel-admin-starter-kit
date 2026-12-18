<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManageUserAccessRequests;
use App\Http\Resources\V1\Access\UserAccessRequestResource;
use App\Models\Team;
use App\Models\User;
use App\Models\UserAccessRequest;
use App\Platform\Auth\Access\AccessRequestReview;
use App\Platform\Auth\SensitiveActionProof;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class UserAccessRequestsController
{
    public function index(Request $request, AccessRequestReview $review, ManageUserAccessRequests $requests, SensitiveActionProof $proof): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', 'in:pending,resolved'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ]);
        $teamId = $this->teamId($request);
        $capabilities = [];
        if ($teamId !== null) {
            $actor = $request->user();
            abort_unless($actor instanceof User && $review->allows($actor, $teamId), 403);
            $capabilities = ['can_approve' => $requests->canApprove($actor, $teamId), 'requires_totp' => $proof->requiresAuthenticator($actor)];
        }
        $query = UserAccessRequest::query()->where('team_id', $teamId)->with('user:id,name,email,email_verified_at');
        if ($teamId !== null) {
            $query->with('team:id,name');
        }
        if (($data['status'] ?? 'pending') === 'pending') {
            $query->whereNull('resolved_at');
        } else {
            $query->whereNotNull('resolved_at');
        }
        $page = $query->latest('id')->paginate(25);

        return response()->json([
            'data' => $page->getCollection()->map(UserAccessRequestResource::forAdmin(...))->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                ...$capabilities,
            ],
        ]);
    }

    public function resolve(Request $request, ManageUserAccessRequests $requests): JsonResponse
    {
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $entry = $requests->resolve($actor->id, (int) $request->route('accessRequest'), $this->teamId($request));

        return response()->json(['data' => UserAccessRequestResource::forAdmin($entry)]);
    }

    public function decide(Request $request, ManageUserAccessRequests $requests, AccessRequestReview $review): JsonResponse
    {
        $actor = $request->user();
        $teamId = $this->teamId($request);
        abort_unless($actor instanceof User && $teamId !== null, 404);
        abort_unless($review->allows($actor, $teamId), 403);
        $data = $request->validate([
            'decision' => ['required', 'in:approved,rejected'],
            'reason' => ['required_if:decision,rejected', 'prohibited_if:decision,approved', 'string', 'max:500'],
            'password' => ['required', 'string', 'max:255'],
            'totp_code' => ['sometimes', 'string', 'regex:/^[0-9]{6}$/D'],
        ]);
        $entry = $requests->decide($actor->id, (int) $request->route('accessRequest'), $teamId,
            $data['decision'], isset($data['reason']) ? trim($data['reason']) : null, $data['password'], $data['totp_code'] ?? null);

        return response()->json(['data' => UserAccessRequestResource::forAdmin($entry)]);
    }

    private function teamId(Request $request): ?string
    {
        $team = $request->attributes->get(Team::class);
        abort_if($request->route('team') !== null && ! $team instanceof Team, 404);

        return $team instanceof Team ? $team->id : null;
    }
}
