<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Access\ManageRoleAssignments;
use App\Actions\Users\UserDirectory;
use App\Http\Requests\V1\Users\ListUsersRequest;
use App\Http\Resources\V1\Users\UserDirectoryEntry;
use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use Illuminate\Http\JsonResponse;

class ListUsers
{
    public function __invoke(ListUsersRequest $request, ManageRoleAssignments $roleAssignments, UserDirectory $directory): JsonResponse
    {
        $filters = $request->validated();
        $actor = $request->user();
        $teams = $directory->teams($actor);
        $query = $directory->filtered($filters, $teams);
        $teamIds = array_column($teams, 'id');
        $showTeams = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
        $canChangeStatus = $actor->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $query->select(['id', 'name', 'email', 'is_admin', 'is_disabled', 'requires_setup']);
        if ($canChangeStatus) {
            $query->addSelect('status_revision')->selectRaw('CASE WHEN email_verified_at IS NULL THEN 0 ELSE 1 END AS email_verified')
                ->selectRaw('CASE WHEN two_factor_secret IS NOT NULL AND two_factor_confirmed_at IS NOT NULL THEN 1 ELSE 0 END AS totp_configured')
                ->withExists('passkeys');
        }
        if ($showTeams) {
            $query->with(['teams' => fn ($relation) => $relation->active()->whereKey($teamIds)
                ->orderBy('teams.name')->orderBy('teams.id')->select(['teams.id', 'teams.name'])]);
        }

        $users = $query->paginate(
            perPage: (int) ($filters['per_page'] ?? 25),
            page: (int) ($filters['page'] ?? 1),
        );

        $platformRoles = PlatformRoles::namesForAccounts($users->getCollection()->modelKeys());

        return response()->json([
            'data' => $users->getCollection()->map(static fn (User $user): array => [
                ...UserDirectoryEntry::identity($user),
                'platform_role' => $platformRoles[$user->id] ?? null,
                'is_admin' => $user->is_admin,
                'is_disabled' => $user->is_disabled,
                ...($showTeams ? ['teams' => $user->teams->map(static fn (Team $team): array => ['id' => $team->id, 'name' => $team->name])->all()] : []),
                ...($canChangeStatus ? ['status_revision' => $user->status_revision, 'security' => [
                    'email_verified' => (bool) $user->getAttribute('email_verified'),
                    'passkey_configured' => (bool) $user->getAttribute('passkeys_exists'),
                    'totp_configured' => (bool) $user->getAttribute('totp_configured'),
                ]] : []),
                ...($user->requires_setup ? ['requires_setup' => true] : []),
            ]),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
                'stats' => $directory->stats(),
                'can_change_status' => $canChangeStatus,
                ...($showTeams ? ['teams' => $teams] : []),
                ...($roleAssignments->availableFor($request->user()) ? ['custom_role_assignment_available' => true] : []),
            ],
        ]);
    }
}
