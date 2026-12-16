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
        Schema::create(PlatformRoles::ROLES, function (Blueprint $table): void {
            $table->string('name', 32)->primary();
            $table->foreignId('role_id')->unique()->constrained(config('permission.table_names.roles'))->restrictOnDelete();
        });
        try {
            Schema::create(PlatformRoles::ASSIGNMENTS, function (Blueprint $table): void {
                $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
                $table->foreignId('role_id')->constrained(PlatformRoles::ROLES, 'role_id')->restrictOnDelete();
            });
            DB::transaction(function (): void {
                $claim = InstallationState::read(lock: true);
                if ($claim?->permission_catalog_ready_at === null) {
                    return;
                }
                if ($claim->permission_teams !== config('permission.teams')) {
                    throw new DomainException('Restore the installed Teams setting before migrating platform roles.');
                }
                PlatformRoles::initializeFromLegacy($claim->permission_teams);
            });
        } catch (Throwable $exception) {
            Schema::dropIfExists(PlatformRoles::ASSIGNMENTS);
            Schema::dropIfExists(PlatformRoles::ROLES);
            throw $exception;
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new LogicException('Restore the paired pre-cutover application and database backup.');
    }
};
