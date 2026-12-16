<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\UserDirectory;
use App\Http\Resources\V1\Users\UserDirectoryEntry;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadUser
{
    public function __invoke(Request $request, UserDirectory $directory, string $user): JsonResponse
    {
        $actor = $request->user();
        $showTeams = config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true;
        $canChangeStatus = $actor->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $query = User::query();
        $directory->project($query, $showTeams ? array_column($directory->teams($actor), 'id') : null, $canChangeStatus);
        $entry = $query->addSelect('username')->findOrFail((int) $user);
        $role = PlatformRoles::namesForAccounts([$entry->id])[$entry->id] ?? null;

        return response()->json(['data' => [
            ...UserDirectoryEntry::listing($entry, $role, $showTeams, $canChangeStatus),
            'username' => $entry->username,
        ]]);
    }
}
