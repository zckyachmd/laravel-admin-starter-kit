<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_status_audits', function (Blueprint $table): void {
            $table->index(['target_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::table('user_status_audits', function (Blueprint $table): void {
            $table->dropIndex(['target_id', 'id']);
        });
    }
};
