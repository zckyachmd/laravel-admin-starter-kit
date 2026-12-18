<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Teams\ManageTeamAccess;
use App\Http\Requests\V1\Users\ListTeamUsersRequest;
use App\Http\Resources\V1\Users\UserDirectoryEntry;
use App\Listeners\TraceApiRequest;
use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Realtime\DirectoryPresence;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

final class ListTeamUsers
{
    public function __invoke(ListTeamUsersRequest $request, TeamPermissions $permissions, TeamWorkspaceAccess $workspace, AuditLogWriter $audit, ManageTeamAccess $access, DirectoryPresence $presence): JsonResponse
    {
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);
        $actor = $request->user();
        $observer = $request->attributes->get(TeamWorkspaceAccess::OBSERVER_ATTRIBUTE) === true;
        abort_unless($actor instanceof User && ($observer ? $workspace->canObserve($actor) : $permissions->allows($actor, $team->id, PermissionCatalog::READ_USERS)), 403);

        $showPresence = ! $observer && DirectoryPresence::available($request);
        $filters = $request->teamFilters();

        $users = User::query()
            ->whereHas('teams', fn ($teams) => $teams->active()->whereKey($team->id))
            ->forUserDirectory($filters['q'] ?? '', null)
            ->paginate(
                perPage: (int) ($filters['per_page'] ?? 25),
                columns: $showPresence ? ['id', 'name', 'email', 'is_disabled', 'requires_setup', 'last_seen_at'] : ['id', 'name', 'email'],
                page: (int) ($filters['page'] ?? 1),
            );

        if ($observer) {
            $connection = DB::connection();
            $connection->transaction(fn () => $audit->record($connection, $actor->id, null, 'team_directory_observed',
                'Application administrator read team directory',
                properties: ['request_id' => TraceApiRequest::requestId($request)], teamId: $team->id));
        }

        $presenceEntries = $showPresence ? $presence->entries($users->getCollection()) : [];

        return response()->json([
            'data' => $users->getCollection()->map(static fn (User $user): array => UserDirectoryEntry::identity($user) + ($presenceEntries[$user->id] ?? [])),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
                ...($showPresence ? ['realtime_presence_channel' => 'private-'.DirectoryPresence::teamChannel($team->id)] : []),
                ...(! $observer && $permissions->allows($actor, $team->id, PermissionCatalog::EXPORT_USERS) ? ['can_export' => true] : []),
                'can_manage_access' => ! $observer && $access->canAssignRoles($team, $actor),
            ],
        ]);
    }
}
