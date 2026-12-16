<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('is_admin')->default(false);
            $table->boolean('is_disabled')->default(false);
        });

        Schema::create('first_admin_claims', function (Blueprint $table): void {
            $table->unsignedTinyInteger('id')->primary();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('first_admin_claims');
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['is_admin', 'is_disabled']);
        });
    }
};
