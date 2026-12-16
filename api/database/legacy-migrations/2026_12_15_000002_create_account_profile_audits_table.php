<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_profile_audits', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_id');
            $table->timestamp('created_at');
            $table->index(['created_at', 'id']);
        });

        Schema::table('user_status_audits', function (Blueprint $table): void {
            $table->index(['created_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::table('user_status_audits', function (Blueprint $table): void {
            $table->dropIndex(['created_at', 'id']);
        });

        Schema::dropIfExists('account_profile_audits');
    }
};
