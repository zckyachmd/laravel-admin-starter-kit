<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('notifications', 'team_id')) {
            Schema::table('notifications', static function (Blueprint $table): void {
                $table->unsignedBigInteger('team_id')->nullable();

                if (Schema::hasTable('teams')) {
                    // Never un-scope a team notification if the team is removed.
                    $table->foreign('team_id')->references('id')->on('teams')->cascadeOnDelete();
                }

                $table->index(['team_id', 'notifiable_id', 'notifiable_type', 'type', 'created_at'], 'notifications_team_latest');
                $table->index(['team_id', 'notifiable_id', 'notifiable_type', 'type', 'read_at'], 'notifications_team_unread');
            });
        }

        if (! Schema::hasColumn('notification_dispatches', 'team_id')) {
            Schema::table('notification_dispatches', static function (Blueprint $table): void {
                $table->unsignedBigInteger('team_id')->nullable();
                $table->unsignedBigInteger('initiator_user_id')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (DB::table('notifications')->whereNotNull('team_id')->exists()
            || DB::table('notification_dispatches')->whereNotNull('team_id')->exists()) {
            throw new RuntimeException('Cannot roll back while scoped inbox rows or dispatches exist.');
        }

        Schema::table('notification_dispatches', static function (Blueprint $table): void {
            $table->dropColumn(['team_id', 'initiator_user_id']);
        });
        Schema::table('notifications', static function (Blueprint $table): void {
            if (Schema::hasTable('teams')) {
                $table->dropForeign(['team_id']);
            }
            $table->dropIndex('notifications_team_latest');
            $table->dropIndex('notifications_team_unread');
            $table->dropColumn('team_id');
        });
    }
};
