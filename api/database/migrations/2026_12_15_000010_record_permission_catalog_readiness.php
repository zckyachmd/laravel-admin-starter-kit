<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('first_admin_claims', function (Blueprint $table): void {
            $table->timestamp('permission_catalog_ready_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('first_admin_claims', function (Blueprint $table): void {
            $table->dropColumn('permission_catalog_ready_at');
        });
    }
};
