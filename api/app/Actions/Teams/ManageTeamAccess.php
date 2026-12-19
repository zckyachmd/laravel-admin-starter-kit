<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\RoleAssignmentCounts;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Settings\InstanceSettings;
use DomainException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as Query;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

final readonly class ManageTeamAccess
{
    private const DELEGABLE = [
        PermissionCatalog::ACCESS, PermissionCatalog::READ_USERS, PermissionCatalog::MANAGE_OWN_ACCOUNT,
        PermissionCatalog::EXPORT_USERS, PermissionCatalog::INVITE_MEMBER,
        PermissionCatalog::READ_ACCESS_CATALOG, PermissionCatalog::READ_ACTIVITY,
    ];

    public function __construct(
        private TeamPermissions $permissions,
        private SensitiveActionProof $proof,
        private AuditLogWriter $audit,
        private RemoveTeamMember $members,
        private TeamAdministratorGuard $administrators,
    ) {}

    public function canReadRoles(string $teamId, User $actor): bool
    {
        return $this->featureAvailable('role_definitions') && $this->canReadCatalog($teamId, $actor);
    }

    private function featureAvailable(string $feature): bool
    {
        return config('auth.access.'.$feature.'_allowed') === true && InstanceSettings::values()[$feature];
    }

    private function canReadCatalog(string $teamId, User $actor): bool
    {
        return $this->permissions->allows($actor, $teamId, PermissionCatalog::READ_ACCESS_CATALOG)
            && $this->administrators->holdsCompleteRole($teamId, $actor);
    }

    public function canAssignRoles(Team $team, User $actor): bool
    {
        try {
            $this->authorize($team, $actor, 'role_assignments');

            return true;
        } catch (HttpExceptionInterface) {
            return false;
        }
    }

    /** @return array<string, mixed> */
    public function index(Team $team, User $actor, int $page, int $perPage, ?string $userId = null): array
    {
        $this->authorize($team, $actor, $userId === null ? 'role_definitions' : 'role_assignments');
        $system = array_keys(PermissionCatalog::configured()['roles']);
        $query = $this->roles($team)->with('permissions')->orderBy('name')->orderBy('id');
        $assignments = [];
        $eligible = false;
        if ($userId !== null) {
            $target = $team->members()->whereKey($userId)->firstOrFail(['users.id', 'users.is_disabled', 'users.requires_setup']);
            $eligible = ! $target->is_disabled && ! $target->requires_setup;
            $query->whereNotIn('name', $system);
            $assignments = $this->assignments($team, $userId)->pluck($this->roleKey())->map(fn ($id): int => (int) $id)->all();
        }
        $roles = $query->paginate($perPage, ['*'], 'page', $page);
        $counts = $userId === null ? RoleAssignmentCounts::scoped($roles->getCollection()->modelKeys(), [$this->teamKey() => $team->id]) : [];
        $data = $roles->getCollection()->map(function (Role $role) use ($system, $assignments, $userId, $eligible, $counts): array {
            $entry = $this->present($role, $system);
            if ($userId !== null) {
                unset($entry['is_system'], $entry['definition_revision']);
                $entry['assigned'] = in_array($role->id, $assignments, true);
                $entry['assignable'] = $eligible && $this->delegable($entry['permissions']);
            } else {
                $entry['assigned_users_count'] = $counts[$role->id] ?? 0;
            }

            // Report effective team grants, but use stored grants for assignment and edit eligibility.
            $entry['permissions'] = PermissionCatalog::teamScoped($entry['permissions']);

            return $entry;
        })->values()->all();

        return [
            'data' => ['roles' => $data, 'requires_totp' => $this->proof->requiresAuthenticator($actor)]
                + ($userId === null ? ['permissions' => array_values(array_intersect(self::DELEGABLE, PermissionCatalog::configured()['permissions']))] : []),
            'meta' => ['current_page' => $roles->currentPage(), 'per_page' => $roles->perPage(), 'total' => $roles->total(), 'last_page' => $roles->lastPage()],
        ];
    }

    /** @param list<string> $grants
     * @return array{id:int,name:string,permissions:list<string>,is_system:bool,definition_revision:int}
     */
    public function writeRole(Team $team, string $actorId, ?int $roleId, ?int $expectedRevision, string $name, array $grants, #[SensitiveParameter] string $password, #[SensitiveParameter] ?string $code, ?string $requestId = null): array
    {
        $entry = DB::transaction(function () use ($team, $actorId, $roleId, $expectedRevision, $name, $grants, $password, $code, $requestId): array {
            $team = $this->lockTeam($team);
            $actor = $this->lockedActor($team, $actorId, 'role_definitions');
            $system = array_keys(PermissionCatalog::configured()['roles']);
            $role = $roleId === null
                ? new Role([$this->teamKey() => $team->id, 'guard_name' => 'web'])
                : $this->roles($team)->lockForUpdate()->findOrFail($roleId);
            $previous = $role->exists ? $this->present($role, $system) : null;
            abort_if($previous !== null && $previous['definition_revision'] !== $expectedRevision, 412, __('role-definitions.stale_revision'));
            abort_if($previous !== null && ($previous['is_system'] || ! $this->delegable($previous['permissions'])), 409, __('role-definitions.immutable'));
            sort($grants);
            $this->proof->verify($actor, $password, $code);

            if (in_array($name, ['member', PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN], true) || in_array($name, $system, true) || $this->roles($team)->where('name', $name)
                ->when($roleId !== null, fn ($query) => $query->whereKeyNot($roleId))->exists()) {
                throw ValidationException::withMessages(['name' => __('role-definitions.name_taken')]);
            }
            if (! $this->delegable($grants)) {
                throw ValidationException::withMessages(['permissions' => __('role-definitions.unknown_permissions')]);
            }
            if ($previous !== null && $previous['name'] === $name && $previous['permissions'] === $grants) {
                return $previous;
            }
            abort_if($roleId !== null && DB::table(config('permission.table_names.model_has_roles'))
                ->where($this->roleKey(), $roleId)->exists(), 409, __('role-definitions.immutable'));

            $permissionIds = Permission::query()->where('guard_name', 'web')->whereIn('name', $grants)->pluck('id');
            abort_unless($permissionIds->count() === count($grants), 503);
            $role->name = $name;
            $role->setAttribute('definition_revision', $previous === null ? 0 : $previous['definition_revision'] + 1);
            abort_unless($role->save(), 503);
            $role->permissions()->sync($permissionIds);
            $this->audit->record(DB::connection(), $actor->id, null, $previous === null ? 'team_role_created' : 'team_role_updated',
                'Team role definition changed', ['old' => $previous === null ? [] : [
                    'id' => $previous['id'], 'name' => $previous['name'], 'permissions' => $previous['permissions'], 'is_system' => $previous['is_system'],
                ], 'attributes' => ['name' => $name, 'permissions' => $grants]],
                ['role_id' => $role->id] + ($requestId === null ? [] : ['request_id' => $requestId]), teamId: $team->id);

            return $this->present($role->load('permissions'), $system);
        });

        app(PermissionRegistrar::class)->forgetCachedPermissions();

        return $entry;
    }

    /** @return array{role_id:int,assigned:bool} */
    public function assign(Team $team, string $actorId, string $userId, int $roleId, bool $assign, #[SensitiveParameter] string $password, #[SensitiveParameter] ?string $code, ?string $requestId = null): array
    {
        return DB::transaction(function () use ($team, $actorId, $userId, $roleId, $assign, $password, $code, $requestId): array {
            $team = $this->lockTeam($team);
            $accounts = User::query()->whereKey([$actorId, $userId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            $target = $accounts->get($userId);
            abort_unless($actor !== null, 403);
            $this->authorize($team, $actor, 'role_assignments');
            abort_unless($target !== null && $team->members()->whereKey($userId)->exists(), 404);
            $role = $this->roles($team)->lockForUpdate()->findOrFail($roleId);
            $entry = $this->present($role, array_keys(PermissionCatalog::configured()['roles']));
            abort_if($entry['is_system'] || ! $this->delegable($entry['permissions'])
                || ($assign && ($target->is_disabled || $target->requires_setup)), 409, __('role-definitions.immutable'));
            $this->proof->verify($actor, $password, $code);

            $pivot = $this->assignments($team, $target->id)->where($this->roleKey(), $roleId);
            if ($pivot->exists() !== $assign) {
                if ($assign) {
                    abort_unless($pivot->insert($this->identity($team, $target->id) + [$this->roleKey() => $roleId]), 503);
                } else {
                    abort_unless($pivot->delete() === 1, 503);
                }
                $this->audit->record(DB::connection(), $actor->id, $target->id, 'team_role_assignment_changed',
                    'Team role assignment changed', ['old' => ['assigned' => ! $assign], 'attributes' => ['assigned' => $assign]],
                    ['role_id' => $roleId] + ($requestId === null ? [] : ['request_id' => $requestId]), teamId: $team->id);
            }

            return ['role_id' => $roleId, 'assigned' => $assign];
        });
    }

    public function removeMember(Team $team, string $actorId, string $userId, #[SensitiveParameter] string $password, #[SensitiveParameter] ?string $code, ?string $requestId = null): void
    {
        DB::transaction(function () use ($team, $actorId, $userId, $password, $code, $requestId): void {
            $team = $this->lockTeam($team);
            $actor = $this->lockedActor($team, $actorId, null);
            $team->members()->whereKey($userId)->firstOrFail(['users.id']);
            $this->proof->verify($actor, $password, $code);
            try {
                if ($this->members->execute($team->id, $userId)) {
                    $this->audit->record(DB::connection(), $actor->id, $userId, 'team_member_removed', 'Team member removed',
                        ['old' => ['member' => true], 'attributes' => ['member' => false]],
                        properties: $requestId === null ? [] : ['request_id' => $requestId], teamId: $team->id);
                }
            } catch (DomainException) {
                abort(409, __('role-definitions.immutable'));
            }
        });
    }

    private function lockTeam(Team $team): Team
    {
        return Team::query()->active()->whereKey($team->id)->lockForUpdate()->firstOrFail();
    }

    private function lockedActor(Team $team, string $actorId, ?string $feature): User
    {
        $actor = User::query()->lockForUpdate()->find($actorId);
        abort_unless($actor !== null, 403);
        $this->authorize($team, $actor, $feature);

        return $actor;
    }

    private function authorize(Team $team, User $actor, ?string $feature): void
    {
        if ($feature !== null) {
            abort_unless($this->featureAvailable($feature), 404);
        }
        abort_unless($this->canReadCatalog($team->id, $actor), 403);
    }

    /** @return Builder<Role> */
    private function roles(Team $team): Builder
    {
        return Role::query()->where($this->teamKey(), $team->id)->where('guard_name', 'web');
    }

    private function assignments(Team $team, string $userId): Query
    {
        return DB::table(config('permission.table_names.model_has_roles'))->where($this->identity($team, $userId));
    }

    /** @return array<string, int|string> */
    private function identity(Team $team, string $userId): array
    {
        return [$this->teamKey() => $team->id, 'model_type' => (new User)->getMorphClass(), config('permission.column_names.model_morph_key') => $userId];
    }

    private function teamKey(): string
    {
        return config('permission.column_names.team_foreign_key');
    }

    private function roleKey(): string
    {
        return config('permission.column_names.role_pivot_key') ?? 'role_id';
    }

    /** @param list<string> $grants */
    private function delegable(array $grants): bool
    {
        return array_diff($grants, self::DELEGABLE) === []
            && array_diff($grants, PermissionCatalog::configured()['permissions']) === [];
    }

    /** @return list<string> */
    private function grants(Role $role): array
    {
        return $role->permissions->where('guard_name', 'web')->pluck('name')->sort()->values()->all();
    }

    /** @param list<string> $system
     * @return array{id:int,name:string,permissions:list<string>,is_system:bool,definition_revision:int}
     */
    private function present(Role $role, array $system): array
    {
        return ['id' => (int) $role->id, 'name' => $role->name, 'permissions' => $this->grants($role), 'definition_revision' => (int) $role->getAttribute('definition_revision'), 'is_system' => in_array($role->name, $system, true)];
    }
}
