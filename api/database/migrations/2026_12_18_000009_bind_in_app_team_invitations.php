<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('team_invitations')) {
            Schema::table('team_invitations', function (Blueprint $table): void {
                $table->uuid('in_app_id')->nullable()->unique();
                $table->foreignUuid('in_app_recipient_id')->nullable()->constrained('users')->nullOnDelete();
                $table->index(['in_app_recipient_id', 'expires_at']);
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('team_invitations')) {
            Schema::table('team_invitations', function (Blueprint $table): void {
                $table->dropForeign(['in_app_recipient_id']);
                $table->dropUnique(['in_app_id']);
                $table->dropIndex(['in_app_recipient_id', 'expires_at']);
                $table->dropColumn(['in_app_id', 'in_app_recipient_id']);
            });
        }
    }
};
