<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('activity_log', function (Blueprint $table): void {
            $table->unsignedBigInteger('team_id')->nullable();
            $table->index(['team_id', 'log_name', 'event', 'id'], 'activity_log_team_events');
        });
        Schema::table('audit_log', function (Blueprint $table): void {
            $table->unsignedBigInteger('team_id')->nullable();
            $table->index(['team_id', 'log_name', 'created_at', 'id'], 'audit_log_team_recent');
        });
    }

    public function down(): void
    {
        foreach (['activity_log', 'audit_log'] as $table) {
            if (DB::table($table)->whereNotNull('team_id')->exists()) {
                throw new LogicException('Cannot remove team history scope while team records exist.');
            }
        }

        foreach (['activity_log' => 'activity_log_team_events', 'audit_log' => 'audit_log_team_recent'] as $name => $index) {
            Schema::table($name, function (Blueprint $table) use ($index): void {
                $table->dropIndex($index);
                $table->dropColumn('team_id');
            });
        }
    }
};
