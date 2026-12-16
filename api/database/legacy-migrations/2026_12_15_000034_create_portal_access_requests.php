<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_access_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // Pending requests store their account ID here. Resolved requests release the slot.
            $table->unsignedBigInteger('pending_user_id')->nullable()->unique();
            $table->string('reason', 500);
            $table->timestamp('requested_at');
            $table->timestamp('resolved_at')->nullable();
            $table->index(['user_id', 'id']);
            $table->index(['resolved_at', 'id']);
        });

        Schema::create('portal_access_request_audits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('request_id')->constrained('portal_access_requests')->cascadeOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('event', 16);
            $table->timestamp('created_at');
            $table->unique(['request_id', 'event']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portal_access_request_audits');
        Schema::dropIfExists('portal_access_requests');
    }
};
