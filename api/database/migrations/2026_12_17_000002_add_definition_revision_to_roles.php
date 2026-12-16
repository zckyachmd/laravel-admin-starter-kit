<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table(config('permission.table_names.roles'), static function (Blueprint $table): void {
            $table->unsignedBigInteger('definition_revision')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table(config('permission.table_names.roles'), static function (Blueprint $table): void {
            $table->dropColumn('definition_revision');
        });
    }
};
