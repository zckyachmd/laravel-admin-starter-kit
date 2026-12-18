<?php

namespace App\Platform\Auth\Access;

use App\Models\Team;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final readonly class TeamWorkspaceAccess
{
    public const string OBSERVER_ATTRIBUTE = 'team_workspace_observer';

    public function __construct(private TeamPermissions $teamPermissions, private PortalPermissions $portalPermissions) {}

    /** @return list<array{id: int, public_id: string, name: string, read_only?: true}> */
    public function choices(User $user): array
    {
        $member = $this->teamPermissions->eligibleTeams($user);
        if (! $this->canObserve($user)) {
            return $member;
        }

        $teams = Team::query()->active()
            ->whereDoesntHave('members', fn ($members) => $members->whereKey($user->getKey()))
            ->orderBy('id')->get(['id', 'public_id', 'name']);
        foreach ($teams as $team) {
            $member[] = ['id' => $team->id, 'public_id' => $team->public_id, 'name' => $team->name, 'read_only' => true];
        }

        return $member;
    }

    /** @return array<string, mixed>|null */
    public function current(User $user, mixed $preferred): ?array
    {
        if (config('permission.teams') !== true) {
            return [];
        }

        if (config('auth.access.team_workspace_enabled') !== true) {
            $name = DB::table('teams')->join('team_memberships', 'team_memberships.team_id', '=', 'teams.id')
                ->where('teams.slug', 'default')->where('team_memberships.user_id', $user->getKey())->value('teams.name');

            return is_string($name) && $name !== '' ? ['active_team_name' => $name] : [];
        }

        $teams = $this->choices($user);
        $instance = $user->can('access-admin');
        if ($teams === [] && ! $instance) {
            return null;
        }
        $selected = collect($teams)->firstWhere('id', '===', $preferred);
        // For an instance actor, a stale choice returns to Application, not an arbitrary team.
        $selected ??= $instance ? null : collect($teams)->first(static fn (array $team): bool => ! isset($team['read_only']));

        return [
            'teams' => $teams,
            'can_use_instance' => $instance,
            'active_team_id' => $selected['id'] ?? null,
            ...($selected === null ? [] : [
                'active_team_name' => $selected['name'],
                'active_team_read_only' => $selected['read_only'] ?? false,
            ]),
        ];
    }

    /** @return array{id:int,public_id:string,name:string,read_only?:true}|null */
    public function select(User $user, ?int $id): ?array
    {
        $selected = $id === null ? null : collect($this->choices($user))->firstWhere('id', '===', $id);
        abort_if($id === null ? ! $user->can('access-admin') : $selected === null, 403);

        return $selected === null ? null : [
            'id' => $selected['id'], 'public_id' => $selected['public_id'],
            'name' => $selected['name'],
            ...(($selected['read_only'] ?? false) ? ['read_only' => true] : []),
        ];
    }

    public function canObserve(User $user): bool
    {
        return config('permission.teams') === true
            && config('auth.access.team_workspace_enabled') === true
            && $this->portalPermissions->allows($user, PermissionCatalog::OBSERVE_TEAMS);
    }
}
