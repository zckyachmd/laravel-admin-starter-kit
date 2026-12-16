<?php

namespace App\Platform\Auth\Access;

use App\Models\Team;
use App\Models\User;

final readonly class TeamWorkspaceAccess
{
    public const string OBSERVER_ATTRIBUTE = 'team_workspace_observer';

    public function __construct(private TeamPermissions $teamPermissions, private PortalPermissions $portalPermissions) {}

    /** @return list<array{id: int, name: string, read_only?: true}> */
    public function choices(User $user): array
    {
        $member = $this->teamPermissions->eligibleTeams($user);
        if (! $this->canObserve($user)) {
            return $member;
        }

        $observer = Team::query()->active()
            ->whereDoesntHave('members', fn ($members) => $members->whereKey($user->getKey()))
            ->orderBy('id')->get(['id', 'name'])
            ->map(static fn (Team $team): array => ['id' => $team->id, 'name' => $team->name, 'read_only' => true])
            ->all();

        return [...$member, ...$observer];
    }

    public function canObserve(User $user): bool
    {
        return config('permission.teams') === true
            && config('auth.access.team_workspace_enabled') === true
            && $this->portalPermissions->allows($user, PermissionCatalog::OBSERVE_TEAMS);
    }
}
