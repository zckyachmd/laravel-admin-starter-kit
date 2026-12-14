<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('requires_setup')->default(false);
        });

        Schema::create('member_invitations', function (Blueprint $table): void {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->char('token_digest', 64)->unique();
            $table->char('email_digest', 64);
            $table->timestamp('expires_at');
        });

        Schema::create('member_invitation_audits', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->unsignedBigInteger('actor_id')->nullable();
            $table->string('action', 12);
            $table->string('channel', 5)->nullable();
            $table->timestamp('created_at');
            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('member_invitation_audits');
        Schema::dropIfExists('member_invitations');

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('requires_setup');
        });
    }
};
