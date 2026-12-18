<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Teams\ManageTeamAccess;
use App\Actions\Users\EndUserSessions;
use App\Actions\Users\UserDirectory;
use App\Http\Resources\V1\Users\UserDirectoryEntry;
use App\Models\Team;
use App\Models\User;
use App\Support\PublicIds;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ReadUser
{
    public function __invoke(Request $request, UserDirectory $directory, string $user, ManageTeamAccess $teamAccess, EndUserSessions $sessions): JsonResponse
    {
        $actor = $request->user();
        $showTeams = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
        $canChangeStatus = $actor->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $query = User::query();
        $directory->project($query, $showTeams ? array_column($directory->teams($actor), 'id') : null, $canChangeStatus);
        $entry = $query->addSelect('username')->where('id', $user)->firstOrFail();
        $role = PlatformRoles::namesForAccounts([$entry->id])[$entry->id] ?? null;

        $teamIds = $showTeams ? $entry->teams->modelKeys() : [];
        $manageableTeams = $showTeams
            ? $entry->teams->filter(fn (Team $team): bool => $teamAccess->canAssignRoles($team, $actor))->pluck('id')->all()
            : [];
        $visibleRoles = array_values(array_filter($teamIds, fn (string $teamId): bool => $teamAccess->canReadRoles($teamId, $actor)));

        $data = UserDirectoryEntry::listing($entry, $role, $showTeams, $canChangeStatus);
        if ($canChangeStatus) {
            $data['security']['passkey_count'] = $entry->passkeys()->count();
        }
        $sessionControl = $sessions->capability($actor, $entry);

        return response()->json(['data' => [
            ...$data,
            ...($directory->securityAssistance($actor, [$entry]) !== [] ? ['can_open_security' => true] : []),
            ...($sessionControl === null ? [] : ['session_control' => $sessionControl]),
            'username' => $entry->username,
            ...($manageableTeams === [] ? [] : ['role_manageable_team_ids' => array_values($manageableTeams)]),
            ...($visibleRoles === [] ? [] : ['team_roles' => $this->teamRoles($entry, $visibleRoles)]),
        ]]);
    }

    /** @param list<string> $teamIds
     * @return list<array{team_id: string|null, roles: list<string>}>
     */
    private function teamRoles(User $entry, array $teamIds): array
    {
        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $teamKey = $columns['team_foreign_key'];
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';

        $roles = DB::table($tables['model_has_roles'].' as assignments')
            ->join($tables['roles'].' as roles', 'roles.id', '=', 'assignments.'.$roleKey)
            ->join('team_memberships as memberships', function ($join) use ($columns, $teamKey, $entry): void {
                $join->on('memberships.team_id', '=', 'assignments.'.$teamKey)
                    ->on(PublicIds::asText($entry->getConnection(), 'memberships.user_id'), '=', 'assignments.'.$columns['model_morph_key']);
            })
            ->whereColumn('roles.'.$teamKey, 'assignments.'.$teamKey)
            ->where('roles.guard_name', 'web')
            ->where('assignments.model_type', $entry->getMorphClass())
            ->where('assignments.'.$columns['model_morph_key'], $entry->id)
            ->whereIn('assignments.'.$teamKey, $teamIds)
            ->orderBy('roles.name')->get(['assignments.'.$teamKey.' as team_id', 'roles.name'])
            ->groupBy('team_id');

        return array_map(static fn (string $teamId): array => [
            'team_id' => $entry->teams->firstWhere('id', $teamId)?->id,
            'roles' => $roles->get($teamId, collect())->pluck('name')->unique()->values()->all(),
        ], $teamIds);
    }
}
