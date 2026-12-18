<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

final readonly class ManageTeamLifecycle
{
    public function __construct(private AuditLogWriter $audit) {}

    public function create(string $slug, string $name, string $adminId): string
    {
        $this->requireOperator();
        $name = trim($name);
        if ($slug === 'default' || preg_match('/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/D', $slug) !== 1
            || strlen($slug) > 64 || $name === '' || mb_strlen($name) > 120) {
            throw new DomainException('Provide a new team slug and name.');
        }

        return DB::transaction(function () use ($slug, $name, $adminId): string {
            $this->requireInstallation();
            if (Team::query()->where('slug', $slug)->exists()) {
                throw new DomainException('The team slug already exists.');
            }

            $team = new Team;
            if (! $team->forceFill(['slug' => $slug, 'name' => $name])->save()) {
                throw new DomainException('The team was not created.');
            }
            $this->appointLocked($team, $adminId);
            $this->audit->record(DB::connection(), null, $adminId, 'team_created', 'Team created by deployment operator',
                properties: ['team_id' => (string) $team->getKey()], teamId: null);

            return (string) $team->getKey();
        });
    }

    public function createFromPortal(User $actor, string $name, ?string $description): Team
    {
        return DB::transaction(function () use ($actor, $name, $description): Team {
            $owner = User::query()->lockForUpdate()->findOrFail($actor->id);
            // Match role-assignment's account then installation order. The claim serializes creation across owners.
            $this->requireInstallation(lock: true);
            abort_unless($owner->email_verified_at !== null && app(PortalPermissions::class)->allows($owner, PermissionCatalog::CREATE_TEAMS), 403);

            $name = trim($name);
            if ($name === '' || Team::query()->whereRaw('LOWER(TRIM(name)) = LOWER(?)', [$name])->exists()) {
                throw ValidationException::withMessages(['name' => __('Choose a team name that is not already in use.')]);
            }

            $team = new Team;
            $team->forceFill([
                'name' => $name, 'description' => $description, 'owner_user_id' => $owner->id,
                'slug' => (Str::substr(Str::slug($name), 0, 25) ?: 'team').'-'.Str::uuid7(),
            ])->saveOrFail();
            $this->appointLocked($team, $owner->id, $owner->id);
            $this->audit->record(DB::connection(), $owner->id, $owner->id, 'team_created', 'Team created in Portal',
                properties: ['team_id' => $team->id], teamId: null);

            return $team;
        }, 3);
    }

    public function appoint(string $teamId, string $adminId): void
    {
        $this->requireOperator();
        DB::transaction(function () use ($teamId, $adminId): void {
            $this->requireInstallation();
            $team = $this->lockTeam($teamId);
            // Instance default ownership remains governed by the original operator path.
            if ($team->getAttribute('slug') === 'default') {
                throw new DomainException('Use the existing instance operator command for the default team.');
            }
            $this->appointLocked($team, $adminId);
        });
    }

    public function archive(string $teamId): void
    {
        $this->requireOperator();
        DB::transaction(function () use ($teamId): void {
            $this->requireInstallation();
            $team = $this->lockTeam($teamId);
            if ($team->getAttribute('slug') === 'default') {
                throw new DomainException('The default team cannot be archived while it backs instance access.');
            }
            if (! $team->forceFill(['archived_at' => now('UTC')])->save()) {
                throw new DomainException('The team was not archived.');
            }
            $this->audit->record(DB::connection(), null, null, 'team_archived', 'Team archived by deployment operator',
                properties: ['team_id' => $teamId], teamId: null);
        });
    }

    private function appointLocked(Team $team, string $adminId, ?string $operatorId = null): void
    {
        $user = User::query()->whereKey($adminId)->where('is_disabled', false)->where('requires_setup', false)
            ->whereNotNull('password')->lockForUpdate()->first();
        if ($user === null) {
            throw new DomainException('The appointed Admin must be an enabled, setup-complete account.');
        }

        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $teamKey = $columns['team_foreign_key'];
        $teamId = (string) $team->getKey();
        $grants = PermissionCatalog::configured()['roles']['admin'];
        $permissions = DB::table($tables['permissions'])->where('guard_name', 'web')->whereIn('name', $grants)->get(['id']);
        if ($permissions->count() !== count($grants)) {
            throw new DomainException('Sync the full permission catalog before appointing a team Admin.');
        }
        $role = Role::query()->firstOrCreate([$teamKey => $teamId, 'name' => 'admin', 'guard_name' => 'web']);
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';
        $changes = $role->permissions()->sync($permissions->pluck('id')->all());
        DB::table('team_memberships')->insertOrIgnore(['team_id' => $teamId, 'user_id' => $adminId]);
        $assigned = DB::table($tables['model_has_roles'])->insertOrIgnore([
            $teamKey => $teamId, 'model_type' => $user->getMorphClass(), $columns['model_morph_key'] => $adminId,
            $roleKey => $role->getKey(),
        ]);
        if ($assigned > 0 || $changes['attached'] !== [] || $changes['detached'] !== []) {
            $this->audit->record(DB::connection(), $operatorId, $adminId, 'team_admin_appointed',
                $operatorId === null ? 'Team Admin appointed by deployment operator' : 'Initial team Admin appointed in Portal',
                properties: ['team_id' => $teamId, 'role_id' => (int) $role->getKey()], teamId: null);
        }
        DB::afterCommit(fn () => app(PermissionRegistrar::class)->forgetCachedPermissions());
    }

    private function requireInstallation(bool $lock = false): void
    {
        $state = InstallationState::read(lock: $lock);
        if (config('permission.teams') !== true || $state?->permission_teams !== true || $state->permission_catalog_ready_at === null) {
            throw new DomainException('An initialized Teams installation is required.');
        }
    }

    private function requireOperator(): void
    {
        if (! app()->runningInConsole() || ! app()->isDownForMaintenance()) {
            throw new DomainException('Use the deployment console in maintenance mode with requests and workers drained.');
        }
    }

    private function lockTeam(string $teamId): Team
    {
        $team = Team::query()->active()->whereKey($teamId)->lockForUpdate()->first();
        if ($team === null) {
            throw new DomainException('An active team is required.');
        }

        return $team;
    }
}
