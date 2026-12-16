<?php

namespace App\Http\Controllers\Api\V1\Access;

use App\Actions\Access\ManagePortalAccessRequests;
use App\Http\Resources\V1\Access\PortalAccessRequestResource;
use App\Models\PortalAccessRequest;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PortalAccessRequestsController
{
    public function index(Request $request, TeamPermissions $permissions): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', 'in:pending,resolved'],
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ]);
        $teamId = $this->teamId($request);
        if ($teamId !== null) {
            $actor = $request->user();
            abort_unless($actor instanceof User && $permissions->allows($actor, $teamId, PermissionCatalog::CHANGE_MEMBER_STATUS), 403);
        }
        $query = PortalAccessRequest::query()->where('team_id', $teamId)->with('user:id,name,email');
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
            'data' => $page->getCollection()->map(PortalAccessRequestResource::forAdmin(...))->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    public function resolve(Request $request, ManagePortalAccessRequests $requests): JsonResponse
    {
        $actor = $request->user();
        abort_unless($actor instanceof User, 401);
        $entry = $requests->resolve($actor->id, (int) $request->route('accessRequest'), $this->teamId($request));

        return response()->json(['data' => PortalAccessRequestResource::forAdmin($entry)]);
    }

    private function teamId(Request $request): ?int
    {
        $team = $request->attributes->get(Team::class);
        abort_if($request->route('team') !== null && ! $team instanceof Team, 404);

        return $team instanceof Team ? $team->id : null;
    }
}
