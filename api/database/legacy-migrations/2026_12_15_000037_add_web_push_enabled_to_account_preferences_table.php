<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('account_preferences', function (Blueprint $table): void {
            $table->boolean('web_push_enabled')->default(true);
        });
    }

    public function down(): void
    {
        Schema::table('account_preferences', function (Blueprint $table): void {
            $table->dropColumn('web_push_enabled');
        });
    }
};
