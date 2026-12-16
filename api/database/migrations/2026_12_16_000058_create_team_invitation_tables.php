<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('team_user_import_runs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('team_id')->constrained()->restrictOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedSmallInteger('submitted');
            $table->unsignedSmallInteger('rejected');
            $table->timestamp('created_at');
            $table->index(['team_id', 'id']);
        });

        Schema::create('team_invitations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('team_id')->constrained()->restrictOnDelete();
            $table->foreignId('issuer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->char('recipient_digest', 64);
            $table->char('token_digest', 64)->unique();
            $table->char('origin_digest', 64);
            $table->timestamp('expires_at')->index();
            $table->timestamp('accepted_at')->nullable();
            $table->unique(['team_id', 'recipient_digest']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('team_invitations');
        Schema::dropIfExists('team_user_import_runs');
    }
};
