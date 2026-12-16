<?php

use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const string FOREIGN_KEY = 'platform_role_assignments_spatie_role_foreign';

    public function up(): void
    {
        $claim = InstallationState::read();
        $teams = config('permission.teams');
        if (! is_bool($teams) || ($claim === null && InstallationState::query()->exists())
            || ($claim !== null && $claim->permission_teams !== $teams)) {
            throw new DomainException('Restore valid installation state before migrating application roles.');
        }

        $assignments = PlatformRoles::ASSIGNMENTS;
        $registry = PlatformRoles::ROLES;
        $roles = config('permission.table_names.roles');
        if (! Schema::hasColumns($assignments, ['user_id', 'role_id']) || ! Schema::hasIndex($assignments, ['user_id'], 'primary')) {
            throw new DomainException('Application role assignments are unavailable or do not match the expected schema.');
        }

        $canonicalRoles = PlatformRoles::registered()->orderBy('name')->get(['id', 'name']);
        if ($claim?->permission_catalog_ready_at === null) {
            if ($canonicalRoles->isNotEmpty() || DB::table($assignments)->exists()
                || (Schema::hasTable($registry) && DB::table($registry)->exists())) {
                throw new DomainException('Application roles are populated without a reconciled installation.');
            }
        } else {
            if ($canonicalRoles->count() !== 2 || DB::table($assignments)->whereNotIn('role_id', $canonicalRoles->modelKeys())->exists()) {
                throw new DomainException('Application role assignments do not reference unique canonical roles; no data was changed.');
            }
            if (Schema::hasTable($registry) && DB::table($registry)->orderBy('name')->pluck('role_id', 'name')->map(fn ($id): int => (int) $id)->all()
                !== $canonicalRoles->pluck('id', 'name')->map(fn ($id): int => (int) $id)->all()) {
                throw new DomainException('Role registry differs from the canonical Spatie role IDs; no data was changed.');
            }
        }

        $keys = collect(Schema::getForeignKeys($assignments));
        if (! $keys->contains(fn (array $key): bool => $key['columns'] === ['user_id'] && $key['foreign_table'] === 'users'
            && $key['foreign_columns'] === ['id'] && strtolower($key['on_delete'] ?? '') === 'cascade')) {
            throw new DomainException('The application role assignment user constraint is missing.');
        }

        $old = $keys->first(fn (array $key): bool => $key['columns'] === ['role_id'] && $key['foreign_table'] === $registry);
        $direct = $keys->first(fn (array $key): bool => $key['columns'] === ['role_id'] && $key['foreign_table'] === $roles
            && $key['foreign_columns'] === ['id'] && strtolower($key['on_delete'] ?? '') === 'restrict');
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        if ($sqlite && $old !== null && $direct === null) {
            // SQLite reconstructs the table atomically for this replacement.
            Schema::table($assignments, function (Blueprint $table) use ($roles): void {
                $table->dropForeign(['role_id']);
                $table->foreign('role_id', self::FOREIGN_KEY)->references('id')->on($roles)->restrictOnDelete();
            });
        } else {
            // MySQL DDL commits separately; add the new constraint first. On retry, recognize it by target and columns.
            if ($direct === null) {
                Schema::table($assignments, fn (Blueprint $table) => $table
                    ->foreign('role_id', self::FOREIGN_KEY)->references('id')->on($roles)->restrictOnDelete());
            }
            if ($old !== null) {
                if ($sqlite) {
                    throw new DomainException('Both registry and Spatie constraints are present on SQLite; review the migrated schema.');
                }
                Schema::table($assignments, fn (Blueprint $table) => $table->dropForeign($old['name']));
            }
        }

        if (! collect(Schema::getForeignKeys($assignments))->contains(fn (array $key): bool => $key['columns'] === ['role_id']
            && $key['foreign_table'] === $roles && $key['foreign_columns'] === ['id'] && strtolower($key['on_delete'] ?? '') === 'restrict')) {
            throw new DomainException('The application role assignment Spatie constraint was not installed.');
        }
        Schema::dropIfExists($registry);
    }

    public function down(): void
    {
        throw new LogicException('Restore the paired pre-cutover application and database backup.');
    }
};
