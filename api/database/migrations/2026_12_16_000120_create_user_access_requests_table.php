<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = config('permission.teams');

        Schema::create('user_access_requests', function (Blueprint $table) use ($teams): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // Pending requests store their account ID here. Resolved requests release the slot.
            $table->unsignedBigInteger('pending_user_id')->nullable();
            $table->string('reason', 500);
            $table->timestamp('requested_at');
            $table->timestamp('resolved_at')->nullable();
            $table->index(['user_id', 'id'], 'portal_access_requests_user_id_id_index');
            $table->index(['resolved_at', 'id'], 'portal_access_requests_resolved_at_id_index');
            $table->unsignedBigInteger('team_id')->nullable();
            if ($teams) {
                $table->foreign('team_id')->references('id')->on('teams')->restrictOnDelete();
            }
            // Zero is the instance scope. NULL in a unique tuple would not prevent instance duplicates.
            $table->unsignedBigInteger('scope_key')->default(0);
            $table->unique(['scope_key', 'pending_user_id'], 'access_requests_scope_pending_unique');
            $table->index(['team_id', 'resolved_at', 'id'], 'access_requests_scope_status_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_access_requests');
    }
};
