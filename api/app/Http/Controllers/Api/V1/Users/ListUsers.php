<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Access\ManageRoleAssignments;
use App\Actions\Users\UserDirectory;
use App\Actions\Users\UserDirectoryCursor;
use App\Actions\Users\UserExportFiles;
use App\Enums\UserDirectorySort;
use App\Http\Requests\V1\Users\ListUsersRequest;
use App\Http\Resources\V1\Users\UserDirectoryEntry;
use App\Jobs\Users\WriteUserDirectoryExport;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Realtime\DirectoryPresence;
use Illuminate\Http\JsonResponse;

class ListUsers
{
    public function __invoke(ListUsersRequest $request, ManageRoleAssignments $roleAssignments, UserDirectory $directory, DirectoryPresence $presence): JsonResponse
    {
        $filters = $request->validated();
        $actor = $request->user();
        $teams = $directory->teams($actor);
        $query = $directory->filtered($filters, $teams);
        $teamIds = array_column($teams, 'id');
        $showTeams = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
        $canChangeStatus = $actor->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $directory->project($query, $showTeams ? $teamIds : null, $canChangeStatus);

        UserDirectorySort::from($filters['sort'] ?? UserDirectorySort::NameAsc->value)->apply($query);

        $perPage = (int) ($filters['per_page'] ?? 25);
        $stats = $directory->stats();
        if (($filters['pagination'] ?? null) === 'cursor') {
            $cursorCodec = new UserDirectoryCursor($actor->id, $filters, $teamIds);
            [$cursor, $currentPage] = isset($filters['cursor']) ? $cursorCodec->decode($filters['cursor']) : [null, 1];
            $total = ($filters['q'] ?? '') === '' && ! isset($filters['role']) && ! isset($filters['status']) && ! isset($filters['team_id'])
                ? $stats['total']
                : (clone $query)->toBase()->getCountForPagination();
            $users = $query->cursorPaginate(perPage: $perPage, cursor: $cursor);
            $pagination = [
                'current_page' => $currentPage,
                'last_page' => max(1, (int) ceil($total / $perPage)),
                'per_page' => $perPage,
                'total' => $total,
                'next_cursor' => $cursorCodec->encode($users->nextCursor(), $currentPage + 1),
                'prev_cursor' => $cursorCodec->encode($users->previousCursor(), $currentPage - 1),
            ];
        } else {
            $users = $query->paginate(perPage: $perPage, page: (int) ($filters['page'] ?? 1));
            $pagination = [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
            ];
        }

        $platformRoles = PlatformRoles::namesForAccounts($users->getCollection()->modelKeys());

        $assistance = $directory->securityAssistance($actor, $users->getCollection());
        $showPresence = DirectoryPresence::available($request);
        $statuses = $showPresence ? $presence->snapshot($users->getCollection()->modelKeys()) : [];

        return response()->json([
            'data' => $users->getCollection()->map(static fn (User $user): array => [
                ...UserDirectoryEntry::listing($user, $platformRoles[$user->id] ?? null, $showTeams, $canChangeStatus),
                ...(isset($assistance[$user->id]) ? ['can_open_security' => true] : []),
                ...(! $user->is_disabled && isset($statuses[$user->id]) ? ['presence' => $statuses[$user->id]] : []),
            ]),
            'meta' => [
                ...$pagination,
                ...($showPresence ? ['realtime_presence_channel' => 'private-'.DirectoryPresence::CHANNEL] : []),
                'stats' => $stats,
                'can_change_status' => $canChangeStatus,
                ...($actor->can(PermissionCatalog::EXPORT_USERS) && UserExportFiles::configured() && WriteUserDirectoryExport::queueReady()
                    ? ['can_export' => true] : []),
                ...($showTeams ? ['teams' => array_map(static fn (array $team): array => ['id' => $team['public_id'], 'name' => $team['name']], $teams)] : []),
                ...($roleAssignments->availableFor($request->user()) ? ['custom_role_assignment_available' => true] : []),
            ],
        ]);
    }
}
