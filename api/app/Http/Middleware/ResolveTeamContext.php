<?php

namespace App\Http\Middleware;

use App\Models\Team;
use App\Models\User;
use App\Platform\Auth\Access\TeamWorkspaceAccess;
use App\Platform\Installation\InstallationState;
use Closure;
use Illuminate\Http\Request;
use Spatie\Permission\PermissionRegistrar;
use Symfony\Component\HttpFoundation\Response;

final readonly class ResolveTeamContext
{
    public function __construct(private PermissionRegistrar $permissions, private TeamWorkspaceAccess $workspace) {}

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(config('permission.teams') === true, 404);

        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if($user->is_disabled || $user->requires_setup, 403);

        $claim = InstallationState::read();
        abort_unless($claim?->permission_catalog_ready_at !== null
            && in_array($claim->permission_teams, [true, 1, '1'], true), 503);

        $teamId = filter_var($request->route('team'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        abort_if($teamId === false, 404);

        $team = Team::query()->active()->findOrFail($teamId);
        $observer = ! $team->members()->whereKey($user->getKey())->exists();
        // Observe only the existing directory read, not every GET (for example, export and private inbox).
        abort_if($observer && (! $request->routeIs('api.v1.teams.users.index') || ! $this->workspace->canObserve($user)), 404);

        $previous = $this->permissions->getPermissionsTeamId();
        $this->permissions->setPermissionsTeamId($observer ? null : $teamId);
        $this->clearUserPermissions($user);
        $request->attributes->set(Team::class, $team);
        $request->attributes->set(TeamWorkspaceAccess::OBSERVER_ATTRIBUTE, $observer);

        try {
            return $next($request);
        } finally {
            $request->attributes->remove(Team::class);
            $request->attributes->remove(TeamWorkspaceAccess::OBSERVER_ATTRIBUTE);
            $this->permissions->setPermissionsTeamId($previous);
            $this->clearUserPermissions($user);
        }
    }

    private function clearUserPermissions(User $user): void
    {
        $user->unsetRelation('roles')->unsetRelation('permissions');
        $this->permissions->forgetWildcardPermissionIndex($user);
    }
}
