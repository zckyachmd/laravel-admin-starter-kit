<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManagePortalAccessRequests;
use App\Http\Resources\V1\Access\PortalAccessRequestResource;
use App\Models\PortalAccessRequest;
use App\Models\Team;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OwnAccessRequestController
{
    public function show(Request $request, ManagePortalAccessRequests $requests): JsonResponse
    {
        $user = $this->account($request, $requests);
        $teamRequests = $requests->teamsAvailable();
        $showEligibility = $teamRequests || (config('permission.teams') === true
            && config('auth.access.team_workspace_enabled') === true);
        if (! $showEligibility) {
            $requests->authorizeRequester($user);
        }
        $eligibility = $showEligibility ? $requests->requestEligibility($user) : null;
        $canRequestInstance = ! $showEligibility || $requests->canRequestInstance($user);
        $own = PortalAccessRequest::query()->where('user_id', $user->id);
        $entry = $canRequestInstance ? (clone $own)->whereNull('team_id')->latest('id')->first() : null;
        $teams = $teamRequests
            ? $own->whereIn('id', PortalAccessRequest::query()->selectRaw('MAX(id)')
                ->where('user_id', $user->id)->whereNotNull('team_id')->groupBy('team_id'))
                ->with('team:id,name')->latest('id')->limit(50)->get()->map(PortalAccessRequestResource::own(...))->all()
            : [];

        return response()->json([
            'data' => $entry === null ? null : PortalAccessRequestResource::own($entry),
            ...($showEligibility ? ['can_request_instance' => $canRequestInstance, 'request_eligibility' => $eligibility, 'team_requests' => $teams] : []),
        ]);
    }

    public function store(Request $request, ManagePortalAccessRequests $requests): JsonResponse
    {
        $user = $this->account($request, $requests);
        if ($request->input('team_ids', []) === []) {
            $requests->authorizeRequester($user);
        }
        $input = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
            'team_ids' => ['sometimes', 'array', 'list', 'max:10'],
            'team_ids.*' => ['required', 'integer', 'min:1', 'distinct'],
        ]);
        $teamIds = array_map(intval(...), $input['team_ids'] ?? []);
        $entries = $requests->submit($user, $input['reason'], $teamIds);

        return response()->json($teamIds === []
            ? ['data' => PortalAccessRequestResource::own($entries[0])]
            : ['data' => null, 'team_requests' => array_map(PortalAccessRequestResource::own(...), $entries)], 201);
    }

    public function teams(Request $request, ManagePortalAccessRequests $requests): JsonResponse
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
        $page = $query->orderBy('name')->orderBy('id')->paginate(25, ['id', 'name']);

        return response()->json([
            'data' => $page->getCollection()->map(static fn (Team $team): array => ['id' => $team->id, 'name' => $team->name])->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    private function account(Request $request, ManagePortalAccessRequests $requests): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if($request->session()->has('login.id'), 403);
        $requests->authorizeAccount($user);

        return $user;
    }
}
