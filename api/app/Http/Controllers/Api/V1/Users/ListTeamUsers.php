<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Http\Requests\V1\Users\ListPortalUsersRequest;
use App\Http\Resources\V1\Users\PortalUserDirectoryEntry;
use App\Models\PortalTeam;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;

final class ListTeamUsers
{
    public function __invoke(ListPortalUsersRequest $request, TeamPermissions $permissions): JsonResponse
    {
        $team = $request->attributes->get(PortalTeam::class);
        abort_unless($team instanceof PortalTeam, 404);
        $actor = $request->user();
        abort_unless($actor instanceof User && $permissions->allows($actor, $team->id, PermissionCatalog::READ_USERS), 403);

        $filters = $request->validated();
        // The existing status filter is account-wide, not membership status.
        if (isset($filters['status'])) {
            throw ValidationException::withMessages(['status' => __('validation.prohibited', ['attribute' => 'status'])]);
        }

        $users = User::query()
            ->whereHas('portalTeams', fn ($teams) => $teams->active()->whereKey($team->id))
            ->forPortalDirectory($filters['q'] ?? '', null)
            ->paginate(
                perPage: (int) ($filters['per_page'] ?? 25),
                columns: ['id', 'name', 'email', 'requires_setup'],
                page: (int) ($filters['page'] ?? 1),
            );

        return response()->json([
            'data' => $users->getCollection()->map(PortalUserDirectoryEntry::identity(...)),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
            ],
        ]);
    }
}
