<?php

namespace App\Actions\Access;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Installation\InstallationState;
use App\Platform\Settings\InstanceSettings;
use DomainException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final class ManageRoleAssignments
{
    private const ALLOWED = ['users.read', 'access.read', 'activity.read'];

    public function __construct(private PortalPermissions $portal, private SensitiveActionProof $proof, private AuditLogWriter $audit) {}

    public function availableFor(User $actor): bool
    {
        try {
            $this->authorize($actor);

            return true;
        } catch (HttpExceptionInterface) {
            return false;
        }
    }

    /** @return array{roles:list<array{id:int,name:string,permissions:list<string>,assigned:bool,assignable:bool}>,requires_totp:bool} */
    public function forUser(User $actor, string $targetId): array
    {
        [$scope, $system, $permitted] = $this->authorize($actor);
        $target = User::query()->findOrFail($targetId);
        [$assigned, $active] = $this->targetState($scope, $target);
        $role = $this->roles($scope)->whereNotIn('name', $system)->with('permissions')->orderBy('name')->get()
            ->map(function (Role $role) use ($assigned, $active, $permitted): array {
                $permissions = $this->grants($role);
                $id = (int) $role->getKey();

                return [
                    'id' => $id, 'name' => $role->name, 'permissions' => $permissions,
                    'assigned' => $assigned === $id,
                    'assignable' => $active && ($assigned === null || $assigned === $id) && $this->canAssign($permissions, $permitted),
                ];
            })->filter(fn (array $role): bool => $role['assigned'] || $this->canAssign($role['permissions'], $permitted))->values()->all();

        return ['roles' => $role, 'requires_totp' => $this->proof->requiresAuthenticator($actor)];
    }

    /** @return array{role_id:int,assigned:bool} */
    public function write(
        string $actorId,
        string $targetId,
        int $roleId,
        bool $assign,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
    ): array {
        return DB::transaction(function () use ($actorId, $targetId, $roleId, $assign, $password, $code): array {
            // Match CLI grant account lock ordering. Share the definition writer's installation lock.
            $accounts = User::query()->whereKey([$actorId, $targetId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            $target = $accounts->get($targetId);
            abort_if($actor === null, 403);
            InstallationState::read(lock: true);

            [$scope, $system, $permitted] = $this->authorize($actor);
            abort_if($target === null, 404);
            [$assigned, $active] = $this->targetState($scope, $target);
            $role = $this->roles($scope)->lockForUpdate()->findOrFail($roleId);
            abort_if(in_array($role->name, $system, true), 409, __('role-definitions.immutable'));

            if ($assign) {
                abort_unless($active && $this->canAssign($this->grants($role), $permitted)
                    && ($assigned === null || $assigned === $roleId), 409, __('role-definitions.immutable'));
            }
            $this->proof->verify($actor, $password, $code);

            $wasAssigned = $assigned === $roleId;
            if ($wasAssigned !== $assign) {
                $entry = $this->identity($scope, $target) + [$this->roleKey() => $roleId];
                $changed = $assign ? $this->pivots()->insert($entry) : $this->pivots()->where($entry)->delete() === 1;
                abort_unless($changed, 503, __('role-definitions.unavailable'));
                $this->audit->record(
                    DB::connection(), $actor->id, $target->id, 'portal_role_assignment_changed', 'Portal role assignment changed',
                    ['old' => ['assigned' => $wasAssigned], 'attributes' => ['assigned' => $assign]],
                    ['role_id' => $roleId],
                );
            }

            return ['role_id' => $roleId, 'assigned' => $assign];
        });
    }

    /** @return array{array<string,string>,list<string>,list<string>} */
    private function authorize(User $actor): array
    {
        abort_unless(config('auth.access.role_assignments_allowed') === true && InstanceSettings::values()['role_assignments'], 404);
        // With an active team workspace, role changes require an explicit team route and membership.
        abort_if(config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true, 404);
        abort_if(config('permission.teams') === true && config('auth.access.team_workspace_enabled') === true, 404);
        $scope = $this->portal->roleDefinitionScope();
        abort_unless($scope !== null, 404);
        abort_unless($actor->requires_setup === false && $this->portal->isSuperAdmin($actor), 403);

        try {
            $catalog = PermissionCatalog::configured();
        } catch (DomainException) {
            abort(503, __('role-definitions.unavailable'));
        }

        $admin = $this->roles($scope)->where('name', 'admin')->first();
        abort_unless($admin !== null && array_diff($catalog['permissions'], $this->grants($admin)) === [],
            503, __('role-definitions.unavailable'));

        return [$scope, array_keys($catalog['roles']), array_values(array_intersect(self::ALLOWED, $catalog['permissions']))];
    }

    /** @return array{?int,bool} */
    private function targetState(array $scope, User $target): array
    {
        abort_if($target->is_admin, 409, __('role-definitions.immutable'));
        if ($scope !== []) {
            abort_unless(DB::table('team_memberships')->where('team_id', current($scope))
                ->where('user_id', $target->id)->exists(), 409, __('role-definitions.immutable'));
        }

        $admin = $this->roles($scope)->where('name', 'admin')->first();
        abort_if($admin === null, 503, __('role-definitions.unavailable'));

        $assigned = $this->pivots()->where($this->identity($scope, $target))->limit(2)
            ->pluck($this->roleKey())->map(fn ($id): int => (int) $id)->all();
        abort_unless(count($assigned) <= 1 && ! in_array((int) $admin->getKey(), $assigned, true),
            409, __('role-definitions.immutable'));

        return [$assigned[0] ?? null, ! $target->is_disabled && ! $target->requires_setup && (bool) $target->getAuthPassword()];
    }

    /** @return \Illuminate\Database\Eloquent\Builder<Role> */
    private function roles(array $scope): \Illuminate\Database\Eloquent\Builder
    {
        return Role::query()->where($scope)->where('guard_name', 'web')->whereNotIn('name', [PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN]);
    }

    /** @return list<string> */
    private function grants(Role $role): array
    {
        // Treat foreign/unknown guard grants as non-delegable, not as absent.
        return $role->permissions->map(fn ($p): string => $p->guard_name === 'web' ? $p->name : '')->sort()->values()->all();
    }

    private function canAssign(array $permissions, array $permitted): bool
    {
        return $permissions !== [] && array_diff($permissions, $permitted) === [];
    }

    private function pivots(): Builder
    {
        return DB::table(config('permission.table_names.model_has_roles'));
    }

    private function identity(array $scope, User $user): array
    {
        return $scope + [config('permission.column_names.model_morph_key') => $user->id, 'model_type' => $user->getMorphClass()];
    }

    private function roleKey(): string
    {
        return config('permission.column_names.role_pivot_key') ?? 'role_id';
    }
}
