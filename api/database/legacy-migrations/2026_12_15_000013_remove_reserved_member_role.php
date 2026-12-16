<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        $tables = config('permission.table_names');
        $columns = config('permission.column_names');
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';
        $teamKey = $columns['team_foreign_key'];
        $teams = Schema::hasColumn($tables['model_has_roles'], $teamKey);
        if ($teams !== config('permission.teams')) {
            throw new RuntimeException('Restore the installed teams mode before removing the retired Member role.');
        }

        DB::transaction(function () use ($tables, $roleKey, $teamKey, $teams): void {
            DB::table('first_admin_claims')->where('id', 1)->lockForUpdate()->first(['id']);
            $roles = DB::table($tables['roles'])->where('name', 'member')->where('guard_name', 'web');
            $defaultTeam = null;
            if ($teams) {
                $defaultTeam = DB::table('portal_teams')->where('slug', 'default')->value('id');
                if ($defaultTeam === null) {
                    return;
                }
                $roles->where($teamKey, $defaultTeam);
            } elseif (Schema::hasColumn($tables['roles'], $teamKey)) {
                $roles->whereNull($teamKey);
            }

            $ids = $roles->lockForUpdate()->get(['id', 'name', 'guard_name'])
                ->filter(fn (object $role): bool => $role->name === 'member' && $role->guard_name === 'web')->pluck('id');
            if ($ids->isEmpty()) {
                return;
            }
            $assignments = DB::table($tables['model_has_roles'])->whereIn($roleKey, $ids);
            if ($ids->count() !== 1 || DB::table($tables['role_has_permissions'])->whereIn($roleKey, $ids)->exists()
                || DB::table('portal_role_assignment_audits')->whereIn('role_id', $ids)->exists()
                || DB::table('portal_role_definition_audits')->whereIn('role_id', $ids)->exists()
                || (clone $assignments)->where('model_type', '!=', (new User)->getMorphClass())->exists()
                || ($defaultTeam !== null && (clone $assignments)->where($teamKey, '!=', $defaultTeam)->exists())) {
                throw new RuntimeException('The retired Member role differs from the old empty default. Review its data before migrating.');
            }

            $roles->whereIn('id', $ids)->delete(); // Foreign keys remove only this role's assignments.
        });

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        // This data-only cleanup cannot infer old memberships. Restore a pre-upgrade backup for a full downgrade.
    }
};
