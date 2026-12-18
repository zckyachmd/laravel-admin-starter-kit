<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Teams\ManageTeamAccess;
use App\Actions\Teams\TeamAdministratorGuard;
use App\Actions\Teams\TeamRosterQuery;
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
    public function __invoke(ListTeamUsersRequest $request, TeamPermissions $permissions, TeamWorkspaceAccess $workspace, AuditLogWriter $audit, ManageTeamAccess $access, DirectoryPresence $presence, TeamAdministratorGuard $administrators): JsonResponse
    {
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);
        $actor = $request->user();
        $observer = $request->attributes->get(TeamWorkspaceAccess::OBSERVER_ATTRIBUTE) === true;
        abort_unless($actor instanceof User && ($observer ? $workspace->canObserve($actor) : $permissions->allows($actor, $team->id, PermissionCatalog::READ_USERS)), 403);

        $showPresence = ! $observer && DirectoryPresence::available($request);
        $filters = $request->teamFilters(memberMetadata: ! $observer);

        $query = User::query();
        TeamRosterQuery::apply($query, $team, $administrators, $filters);
        $columns = $observer ? ['id', 'name', 'email'] : ['id', 'name', 'email', 'is_disabled', 'requires_setup'];
        if ($showPresence) {
            $columns[] = 'last_seen_at';
        }
        $users = $query->paginate(
            perPage: (int) ($filters['per_page'] ?? 25),
            columns: $columns,
            page: (int) ($filters['page'] ?? 1),
        );

        if ($observer) {
            $connection = DB::connection();
            $connection->transaction(fn () => $audit->record($connection, $actor->id, null, 'team_directory_observed',
                'Application administrator read team directory',
                properties: ['request_id' => TraceApiRequest::requestId($request)], teamId: $team->id));
        }

        $members = $users->getCollection();
        $presenceEntries = $showPresence ? $presence->entries($members) : [];
        $ownerId = $observer ? null : $team->getAttribute('owner_user_id');
        $adminIds = $observer ? [] : array_fill_keys($administrators->assignedAdminIds($team, $members->pluck('id')->all()), true);

        return response()->json([
            'data' => $members->map(static fn (User $user): array => UserDirectoryEntry::identity($user)
                + ($presenceEntries[$user->id] ?? [])
                + ($observer ? [] : ['account_status' => TeamRosterQuery::accountStatus($user), 'is_owner' => $user->id === $ownerId, 'is_team_admin' => isset($adminIds[$user->id])])),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
                ...($showPresence ? ['realtime_presence_channel' => 'private-'.DirectoryPresence::teamChannel($team->id)] : []),
                ...(! $observer && $permissions->allows($actor, $team->id, PermissionCatalog::EXPORT_USERS) ? ['can_export' => true, 'can_export_xlsx' => true] : []),
                ...(! $observer ? ['can_filter_member_details' => true] : []),
                'can_manage_access' => ! $observer && $access->canAssignRoles($team, $actor),
            ],
        ]);
    }
}
