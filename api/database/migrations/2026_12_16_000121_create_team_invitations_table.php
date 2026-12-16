<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (config('permission.teams') !== true) {
            return;
        }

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
            $table->boolean('issued_by_instance')->default(false);
            $table->timestamp('declined_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('team_invitations');
    }
};
