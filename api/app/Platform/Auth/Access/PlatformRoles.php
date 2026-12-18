<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use App\Support\PublicIds;
use DomainException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;

final class PlatformRoles
{
    public const SUPER_ADMIN = 'super-admin';

    public const APP_ADMIN = 'app-admin';

    public const ASSIGNMENTS = 'platform_role_assignments';

    /** @return list<string> */
    public static function grants(string $role): array
    {
        return match ($role) {
            self::SUPER_ADMIN => [...PermissionCatalog::configured()['permissions'], PermissionCatalog::OBSERVE_TEAMS, PermissionCatalog::CREATE_TEAMS],
            self::APP_ADMIN => [
                PermissionCatalog::ACCESS, PermissionCatalog::MANAGE_OWN_ACCOUNT,
                PermissionCatalog::OBSERVE_TEAMS, PermissionCatalog::READ_DIAGNOSTICS,
            ],
            default => throw new DomainException('Unknown platform role.'),
        };
    }

    /** @param list<string> $accountIds
     * @return array<int, string>
     */
    public static function namesForAccounts(array $accountIds): array
    {
        if ($accountIds === []) {
            return [];
        }

        return self::registeredAssignments()->whereIn('assignments.user_id', $accountIds)
            ->pluck('role.name', 'assignments.user_id')->all();
    }

    public static function nameForAccountColumn(string $accountColumn): QueryBuilder
    {
        return self::registeredAssignments()
            ->whereColumn('assignments.user_id', $accountColumn)
            ->select('role.name');
    }

    private static function registeredAssignments(): QueryBuilder
    {
        $table = config('permission.table_names.roles');

        return DB::table(self::ASSIGNMENTS.' as assignments')
            ->join($table.' as role', 'role.id', '=', 'assignments.role_id')
            ->whereIn('assignments.role_id', self::registered()->select('id'));
    }

    /** @return Builder<Role> */
    public static function registered(): Builder
    {
        return self::roles(config('permission.teams') === true)
            ->whereNotExists(function ($duplicate): void {
                $table = config('permission.table_names.roles');
                $duplicate->from($table.' as candidate')
                    ->whereColumn('candidate.name', $table.'.name')
                    ->whereColumn('candidate.guard_name', $table.'.guard_name')
                    ->whereColumn('candidate.id', '!=', $table.'.id');
                if (config('permission.teams') === true) {
                    $duplicate->whereNull('candidate.'.config('permission.column_names.team_foreign_key'));
                }
            });
    }

    /** @return Builder<Role> */
    private static function roles(bool $teams): Builder
    {
        $query = Role::query()->where('guard_name', 'web')->whereIn('name', [self::SUPER_ADMIN, self::APP_ADMIN]);
        if ($teams) {
            $query->whereNull(config('permission.column_names.team_foreign_key'));
        }

        return $query;
    }

    /** Must be serialized by the installation lifecycle. */
    private static function initialize(bool $teams): void
    {
        $scope = $teams ? [config('permission.column_names.team_foreign_key') => null] : [];
        foreach ([self::SUPER_ADMIN, self::APP_ADMIN] as $name) {
            if (Role::query()->where($scope)->where(['name' => $name, 'guard_name' => 'web'])->exists()) {
                throw new DomainException('A reserved platform role already exists without trusted registration.');
            }
            $role = Role::query()->create($scope + ['name' => $name, 'guard_name' => 'web']);
            $ids = collect(self::grants($name))
                ->map(fn (string $grant) => Permission::findOrCreate($grant, 'web')->getKey())->all();
            $role->permissions()->sync($ids);
        }
    }

    /** Require a provisioned Admin, never the account flag alone. */
    public static function initializeFromProvisionedAdmin(bool $teams): void
    {
        $scope = [];
        $teamId = null;
        if ($teams) {
            $teamId = DB::table('teams')->where('slug', 'default')->value('id');
            if ($teamId === null) {
                throw new DomainException('The installed default team is missing.');
            }
            $scope[config('permission.column_names.team_foreign_key')] = $teamId;
        }

        $role = Role::query()->where($scope)->where(['name' => 'admin', 'guard_name' => 'web'])->first();
        $oldGrants = $role?->permissions()->where(config('permission.table_names.permissions').'.guard_name', 'web')
            ->pluck('name')->all() ?? [];
        $expected = PermissionCatalog::configured()['roles']['admin'];
        if ($role === null || array_diff($expected, $oldGrants) !== [] || array_diff($oldGrants, $expected) !== []) {
            throw new DomainException('The provisioned Admin role must have its full permission catalog before platform access can be initialized.');
        }

        $modelKey = config('permission.column_names.model_morph_key');
        $roleKey = config('permission.column_names.role_pivot_key') ?? 'role_id';
        $wrapped = DB::connection()->getQueryGrammar()->wrap($roleKey);
        $assignments = DB::table(config('permission.table_names.model_has_roles'))->where($scope)
            ->where('model_type', (new User)->getMorphClass())->select(PublicIds::asText(DB::connection(), $modelKey))->groupBy($modelKey)
            ->havingRaw('COUNT(*) = 1')->havingRaw('MAX('.$wrapped.') = ?', [$role->id]);
        $accounts = DB::table('users')->where('is_admin', true)->where('is_disabled', false)->where('requires_setup', false)
            ->whereIn(PublicIds::asText(DB::connection(), 'users.id'), $assignments);
        if ($teamId !== null) {
            $accounts->whereIn('id', DB::table('team_memberships')->where('team_id', $teamId)->select('user_id'));
        }
        if (! (clone $accounts)->whereNotNull('password')->where('password', '!=', '')->exists()) {
            throw new DomainException('Platform access must retain an enabled Super Admin with a password.');
        }

        if (self::roles($teams)->exists() || DB::table(self::ASSIGNMENTS)->exists()) {
            self::verifyRestoredCatalog($accounts);

            return;
        }

        self::initialize($teams);
        $superRole = self::registered()->where('name', self::SUPER_ADMIN)->sole();
        DB::table(self::ASSIGNMENTS)->insertUsing(['user_id', 'role_id'], $accounts->select('id')
            ->selectRaw('? as role_id', [$superRole->id]));
    }

    private static function verifyRestoredCatalog(QueryBuilder $accounts): void
    {
        $roles = self::registered()->with('permissions')->get()->keyBy('name');
        if ($roles->count() !== 2) {
            throw new DomainException('Incomplete platform roles require operator recovery.');
        }
        foreach ([self::SUPER_ADMIN, self::APP_ADMIN] as $name) {
            $role = $roles->get($name);
            $expected = self::grants($name);
            sort($expected);
            $actual = $role?->permissions->where('guard_name', 'web')->pluck('name')->sort()->values()->all();
            if ($actual !== $expected || $role->permissions->count() !== count($expected)) {
                throw new DomainException('A populated platform role does not match its expected catalog.');
            }
        }

        $superRole = $roles->get(self::SUPER_ADMIN);
        $stored = DB::table(self::ASSIGNMENTS);
        if ((clone $stored)->where('role_id', '!=', $superRole->id)->exists()
            || (clone $stored)->whereNotIn('user_id', (clone $accounts)->select('id'))->exists()
            || (clone $accounts)->whereNotIn('id', (clone $stored)->select('user_id'))->exists()) {
            throw new DomainException('Existing platform assignments do not match the provisioned administrator accounts; no rows were changed.');
        }
    }
}
