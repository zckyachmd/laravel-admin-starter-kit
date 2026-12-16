<?php

namespace App\Http\Middleware;

use App\Models\PortalTeam;
use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;
use Symfony\Component\HttpFoundation\Response;

final readonly class ResolvePortalTeam
{
    public function __construct(private PermissionRegistrar $permissions) {}

    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(config('permission.teams') === true, 404);

        $user = $request->user();
        abort_unless($user instanceof User, 401);
        abort_if($user->is_disabled || $user->requires_setup, 403);

        $claim = DB::table('first_admin_claims')->where('id', 1)
            ->first(['permission_teams', 'permission_catalog_ready_at']);
        abort_unless($claim?->permission_catalog_ready_at !== null
            && in_array($claim->permission_teams, [true, 1, '1'], true), 503);

        $teamId = filter_var($request->route('team'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        abort_if($teamId === false, 404);

        $team = PortalTeam::query()->active()->whereKey($teamId)
            ->whereHas('members', fn ($members) => $members->whereKey($user->getKey()))
            ->firstOrFail();

        $previous = $this->permissions->getPermissionsTeamId();
        $this->permissions->setPermissionsTeamId($teamId);
        $this->clearUserPermissions($user);
        $request->attributes->set(PortalTeam::class, $team);

        try {
            return $next($request);
        } finally {
            $request->attributes->remove(PortalTeam::class);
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
