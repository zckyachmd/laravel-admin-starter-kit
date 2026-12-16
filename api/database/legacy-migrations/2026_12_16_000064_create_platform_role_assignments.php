<?php

use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        $this->installation();
        if (! Schema::hasTable(PlatformRoles::ROLES)) {
            Schema::create(PlatformRoles::ROLES, function (Blueprint $table): void {
                $table->string('name', 32)->primary();
                $table->foreignId('role_id')->unique()->constrained(config('permission.table_names.roles'))->restrictOnDelete();
            });
        }
        if (! Schema::hasTable(PlatformRoles::ASSIGNMENTS)) {
            Schema::create(PlatformRoles::ASSIGNMENTS, function (Blueprint $table): void {
                $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
                $table->foreignId('role_id')->constrained(PlatformRoles::ROLES, 'role_id')->restrictOnDelete();
            });
        }
        $this->verifySchema();
        DB::transaction(function (): void {
            $claim = $this->installation(lock: true);
            if ($claim?->permission_catalog_ready_at === null) {
                if (DB::table(PlatformRoles::ROLES)->exists() || DB::table(PlatformRoles::ASSIGNMENTS)->exists()) {
                    throw new DomainException('Platform roles are populated before installation readiness; no data was changed.');
                }

                return;
            }

            PlatformRoles::initializeFromLegacy($claim->permission_teams);
        });
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    private function installation(bool $lock = false): ?object
    {
        $claim = InstallationState::read(lock: $lock);
        if ($claim === null && InstallationState::query()->exists()) {
            throw new DomainException('The existing installation state could not be read.');
        }
        if ($claim !== null && $claim->permission_teams !== config('permission.teams')) {
            throw new DomainException('Restore the installed Teams setting before migrating platform roles.');
        }

        return $claim;
    }

    private function verifySchema(): void
    {
        foreach ([
            PlatformRoles::ROLES => [['name', 'role_id'], 'name', [['role_id', config('permission.table_names.roles'), 'id']]],
            PlatformRoles::ASSIGNMENTS => [['user_id', 'role_id'], 'user_id',
                [['user_id', 'users', 'id'], ['role_id', PlatformRoles::ROLES, 'role_id']]],
        ] as $table => [$columns, $primary, $foreignKeys]) {
            $actual = collect(Schema::getForeignKeys($table))->map(fn (array $key): array => [
                $key['columns'][0], $key['foreign_table'], $key['foreign_columns'][0],
            ])->all();
            if (! Schema::hasColumns($table, $columns) || ! Schema::hasIndex($table, [$primary], 'primary')
                || collect($foreignKeys)->contains(fn (array $key): bool => ! in_array($key, $actual, true))) {
                throw new DomainException('An existing platform-role table does not match the expected schema.');
            }
        }
        if (! Schema::hasIndex(PlatformRoles::ROLES, ['role_id'], 'unique')) {
            throw new DomainException('The platform-role registry must have unique role IDs.');
        }
    }

    public function down(): void
    {
        throw new LogicException('Restore the paired pre-cutover application and database backup.');
    }
};
