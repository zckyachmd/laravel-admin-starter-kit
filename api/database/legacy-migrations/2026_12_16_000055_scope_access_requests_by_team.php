<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = Schema::hasTable('teams');
        Schema::table('portal_access_requests', function (Blueprint $table) use ($teams): void {
            $table->unsignedBigInteger('team_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
            }
            // Zero is the instance scope. NULL in a unique tuple would not prevent instance duplicates.
            $table->unsignedBigInteger('scope_key')->default(0);
            $table->unique(['scope_key', 'pending_user_id'], 'access_requests_scope_pending_unique');
            $table->index(['team_id', 'resolved_at', 'id'], 'access_requests_scope_status_index');
        });

        Schema::table('portal_access_requests', function (Blueprint $table): void {
            $table->dropUnique(['pending_user_id']);
        });
    }

    public function down(): void
    {
        if (DB::table('portal_access_requests')->whereNotNull('team_id')->exists()) {
            throw new RuntimeException('Cannot discard team access requests during rollback.');
        }

        Schema::table('portal_access_requests', function (Blueprint $table): void {
            $table->unique('pending_user_id');
            $table->dropUnique('access_requests_scope_pending_unique');
            $table->dropIndex('access_requests_scope_status_index');
        });

        if (Schema::hasTable('teams')) {
            Schema::table('portal_access_requests', function (Blueprint $table): void {
                $table->dropForeign(['team_id']);
            });
        }

        Schema::table('portal_access_requests', function (Blueprint $table): void {
            $table->dropColumn(['team_id', 'scope_key']);
        });
    }
};
