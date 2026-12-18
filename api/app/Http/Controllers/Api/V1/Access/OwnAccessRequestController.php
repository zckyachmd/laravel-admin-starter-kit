<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManageUserAccessRequests;
use App\Http\Resources\V1\Access\UserAccessRequestResource;
use App\Models\Team;
use App\Models\User;
use App\Models\UserAccessRequest;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

final class OwnAccessRequestController
{
    public function show(Request $request, ManageUserAccessRequests $requests): JsonResponse
    {
        $user = $this->account($request, $requests);
        $teamRequests = $requests->teamsAvailable();
        $showEligibility = $requests->enforcesTeamEligibility();
        if (! $showEligibility) {
            $requests->authorizeRequester($user);
        }
        $eligibility = $showEligibility ? $requests->requestEligibility($user) : null;
        $canRequestInstance = ! $showEligibility || $requests->canRequestInstance($user);
        $own = UserAccessRequest::query()->where('user_id', $user->id);
        $entry = $canRequestInstance ? (clone $own)->whereNull('team_id')->latest('id')->first() : null;
        $teams = $teamRequests
            ? $own->whereIn('id', UserAccessRequest::query()->selectRaw('MAX(id)')
                ->where('user_id', $user->id)->whereNotNull('team_id')->groupBy('team_id'))
                ->with('team:id,public_id,name')->latest('id')->limit(50)->get()->map(UserAccessRequestResource::own(...))->all()
            : [];

        return response()->json([
            'data' => $entry === null ? null : UserAccessRequestResource::own($entry),
            'can_request_team' => $teamRequests && $eligibility === 'eligible',
            ...($showEligibility ? ['can_request_instance' => $canRequestInstance, 'request_eligibility' => $eligibility, 'team_requests' => $teams] : []),
        ]);
    }

    public function store(Request $request, ManageUserAccessRequests $requests): JsonResponse
    {
        $user = $this->account($request, $requests);
        if ($request->input('team_ids', []) === []) {
            $requests->authorizeRequester($user);
        }
        $input = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
            'team_ids' => ['sometimes', 'array', 'list', 'max:10'],
            'team_ids.*' => ['required', 'string', 'regex:/\A'.PublicIds::PATTERN.'\z/', 'distinct'],
        ]);
        $teamIds = array_map(PublicIds::teamKey(...), $input['team_ids'] ?? []);
        if (in_array(null, $teamIds, true)) {
            throw ValidationException::withMessages(['team_ids' => 'One or more selected teams do not accept this access request.']);
        }
        $entries = $requests->submit($user, $input['reason'], $teamIds);

        return response()->json($teamIds === []
            ? ['data' => UserAccessRequestResource::own($entries[0])]
            : ['data' => null, 'team_requests' => array_map(UserAccessRequestResource::own(...), $entries)], 201);
    }

    public function teams(Request $request, ManageUserAccessRequests $requests): JsonResponse
    {
        $account = $this->account($request, $requests);
        $input = $request->validate([
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ]);
        if (! $requests->teamsAvailable() || $requests->requestEligibility($account) !== 'eligible') {
            return response()->json(['data' => [], 'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 0]]);
        }

        $query = Team::query()->active();
        $search = $input['q'] ?? '';
        if ($search !== '') {
            $pattern = '%'.strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->whereRaw("LOWER(teams.name) LIKE LOWER(?) ESCAPE '!'", [$pattern]);
        }
        $page = $query->orderBy('name')->orderBy('id')->paginate(25, ['id', 'public_id', 'name']);
        $pendingTeams = $page->isEmpty() ? [] : UserAccessRequest::query()
            ->where('pending_user_id', $account->id)
            ->whereIn('team_id', $page->getCollection()->modelKeys())
            ->pluck('team_id')->all();

        return response()->json([
            'data' => $page->getCollection()->map(static fn (Team $team): array => [
                'id' => $team->public_id,
                'name' => $team->name,
                'has_pending_request' => in_array($team->id, $pendingTeams, true),
            ])->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    private function account(Request $request, ManageUserAccessRequests $requests): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if($request->session()->has('login.id'), 403);
        $requests->authorizeAccount($user);

        return $user;
    }
}
