<?php

namespace App\Actions\Access;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\RoleAssignmentCounts;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Installation\InstallationState;
use App\Platform\Settings\InstanceSettings;
use DomainException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

final class ManageRoleDefinitions
{
    // Do not automatically delegate newly configured abilities. Portal access, diagnostics,
    // system operations, and role management intentionally have no delegated entry here.
    private const DELEGABLE = [
        'account.manage-own', 'users.read', 'users.export',
        'users.change-member-status', 'users.invite-member', 'access.read', 'activity.read',
    ];

    public function __construct(private PortalPermissions $portal, private SensitiveActionProof $proof, private AuditLogWriter $audit) {}

    public function canReadCatalog(User $actor): bool
    {
        return $this->definitionsAvailable() && $this->portal->applicationRoleDefinitionScope() !== null
            && $this->canReadScope($actor);
    }

    private function definitionsAvailable(): bool
    {
        return config('auth.access.role_definitions_allowed') === true && InstanceSettings::values()['role_definitions'];
    }

    private function canReadScope(User $actor): bool
    {
        return ! $actor->requires_setup && $this->portal->isSuperAdmin($actor);
    }

    /** @return array{roles: list<array{id:int,name:string,permissions:list<string>,is_system:bool,definition_revision:int,assigned_users_count:int}>,permissions:list<string>,requires_totp:bool} */
    public function catalog(User $actor): array
    {
        [$scope, $catalog, $delegable] = $this->authorize($actor);

        $protected = [PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN];
        $roles = Role::query()->where($scope)->where('guard_name', 'web');
        if ($this->isApplicationScope($scope)) {
            $roles->where(fn ($query) => $query->whereNotIn('name', $protected)
                ->orWhereIn('id', PlatformRoles::registered()->select('id')));
        } else {
            $roles->whereNotIn('name', $protected);
        }

        $definitions = $roles->with('permissions')->orderBy('name')->get();
        [$platform, $scoped] = $definitions->partition(fn (Role $role): bool => in_array($role->name, $protected, true));
        $counts = RoleAssignmentCounts::platform($platform->modelKeys())
            + RoleAssignmentCounts::scoped($scoped->modelKeys(), $scope);
        $system = [...$protected, ...array_keys($catalog['roles'])];

        return [
            'roles' => $definitions->map(fn (Role $role): array => $this->present($role, $system)
                + ['assigned_users_count' => $counts[$role->id] ?? 0])->values()->all(),
            'permissions' => $delegable,
            'requires_totp' => $this->proof->requiresAuthenticator($actor),
        ];
    }

    /** @param list<string> $permissions
     * @return array{id:int,name:string,permissions:list<string>,is_system:bool,definition_revision:int}
     */
    public function write(
        string $actorId,
        ?int $roleId,
        ?int $expectedRevision,
        string $name,
        array $permissions,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
    ): array {
        try {
            $result = DB::transaction(function () use ($actorId, $roleId, $expectedRevision, $name, $permissions, $password, $code): array {
                $actor = User::query()->lockForUpdate()->findOrFail($actorId);
                // Serialize definition changes on the installation marker before inspecting name or permission state.
                InstallationState::read(lock: true);
                [$scope, $catalog, $delegable] = $this->authorize($actor);
                $systemNames = array_keys($catalog['roles']);

                $role = $roleId === null ? new Role($scope + ['guard_name' => 'web'])
                    : Role::query()->where($scope)->where('guard_name', 'web')->whereNotIn('name', [PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN])->lockForUpdate()->findOrFail($roleId);
                $previous = $role->exists ? $this->present($role, $systemNames) : null;
                if ($previous !== null) {
                    abort_unless($previous['definition_revision'] === $expectedRevision, 412, __('role-definitions.stale_revision'));
                    abort_if($previous['is_system'] || array_diff($previous['permissions'], $delegable) !== []
                        || DB::table(config('permission.table_names.model_has_roles'))
                            ->where(config('permission.column_names.role_pivot_key') ?? 'role_id', $roleId)->exists()
                        || DB::table(PlatformRoles::ASSIGNMENTS)->where('role_id', $roleId)->exists(),
                        409, __('role-definitions.immutable'));
                }

                $this->proof->verify($actor, $password, $code);
                if (array_diff($permissions, $delegable) !== []) {
                    throw ValidationException::withMessages(['permissions' => __('role-definitions.unknown_permissions')]);
                }

                if (in_array($name, ['member', PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN], true) || in_array($name, $systemNames, true) || Role::query()->where($scope)->where('guard_name', 'web')
                    ->where('name', $name)->when($roleId !== null, fn ($query) => $query->where('id', '!=', $roleId))->exists()) {
                    throw ValidationException::withMessages(['name' => __('role-definitions.name_taken')]);
                }

                $grants = Permission::query()->where('guard_name', 'web')->whereIn('name', $permissions)->get();
                abort_unless($grants->count() === count($permissions), 503, __('role-definitions.unavailable'));

                sort($permissions);
                $nameChanged = $previous !== null && $previous['name'] !== $name;
                $permissionsChanged = $previous === null || $previous['permissions'] !== $permissions;
                if ($previous !== null && ! $nameChanged && ! $permissionsChanged) {
                    return $previous;
                }

                $role->name = $name;
                $role->setAttribute('definition_revision', $previous === null ? 0 : $previous['definition_revision'] + 1);
                abort_unless($role->save(), 503, __('role-definitions.unavailable'));
                $role->permissions()->sync($grants->modelKeys());
                $this->audit->record(
                    DB::connection(), $actor->id, null,
                    $previous === null ? 'portal_role_definition_created' : 'portal_role_definition_updated',
                    $previous === null ? 'Portal role definition created' : 'Portal role definition updated',
                    [
                        'old' => ['permission_count' => $previous === null ? null : count($previous['permissions'])],
                        'attributes' => ['permission_count' => count($permissions)],
                    ],
                    ['role_id' => $role->getKey(), 'name_changed' => $nameChanged, 'permissions_changed' => $permissionsChanged],
                );

                return $this->present($role->load('permissions'), $systemNames);
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['name' => __('role-definitions.name_taken')]);
        }

        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $result;
    }

    /** @return array{array<string,string|null>,array{permissions:list<string>,roles:array<string,list<string>>},list<string>} */
    private function authorize(User $actor): array
    {
        abort_unless($this->definitionsAvailable(), 404);
        $scope = $this->portal->applicationRoleDefinitionScope();
        abort_unless($scope !== null, 404);
        abort_unless($this->canReadScope($actor), 403);

        try {
            $catalog = PermissionCatalog::configured();
        } catch (DomainException) {
            abort(503, __('role-definitions.unavailable'));
        }

        $delegable = array_values(array_intersect(self::DELEGABLE, $catalog['permissions']));
        // The independent catalog is already guarded by the actor's complete,
        // registered Super Admin role. Never require or query a team Admin for it.
        if (! $this->isApplicationScope($scope)) {
            $admin = Role::query()->where($scope)->where('guard_name', 'web')->where('name', 'admin')->with('permissions')->first();
            abort_unless($admin !== null && array_diff($catalog['permissions'], $this->grants($admin)) === [],
                503, __('role-definitions.unavailable'));
        }

        sort($delegable);

        return [$scope, $catalog, $delegable];
    }

    /** @param array<string, string|null> $scope */
    private function isApplicationScope(array $scope): bool
    {
        return $scope !== [] && current($scope) === null;
    }

    /** @param list<string> $systemNames
     * @return array{id:int,name:string,permissions:list<string>,is_system:bool,definition_revision:int}
     */
    private function present(Role $role, array $systemNames): array
    {
        return [
            'id' => (int) $role->getKey(),
            'name' => $role->name,
            'permissions' => $this->grants($role),
            'definition_revision' => (int) $role->getAttribute('definition_revision'),
            'is_system' => in_array($role->name, $systemNames, true),
        ];
    }

    /** @return list<string> */
    private function grants(Role $role): array
    {
        $grants = $role->permissions->where('guard_name', 'web')->pluck('name')->values()->all();
        sort($grants);

        return $grants;
    }
}
