<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    public function up(): void
    {
        $permissions = DB::table(config('permission.table_names.permissions'));
        $obsolete = (clone $permissions)->where('guard_name', 'web')->where('name', 'users.import')
            ->first(['id', 'guard_name', 'name']);
        // Match the canonical strings even when the database collation is case-insensitive.
        if ($obsolete?->guard_name === 'web' && $obsolete->name === 'users.import') {
            $permissions->where('id', $obsolete->id)->delete();
        }

        // The permission foreign keys remove only its role and direct grants.
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        throw new LogicException('Retired import grants cannot be reconstructed without a verified database backup.');
    }
};
