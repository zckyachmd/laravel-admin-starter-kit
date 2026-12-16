<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = config('permission.teams');

        Schema::create('notifications', function (Blueprint $table) use ($teams): void {
            $table->uuid('id')->primary();
            $table->string('type', 100);
            // Portal notifications are only sent to users; deleting the recipient deletes their inbox.
            $table->string('notifiable_type', 120);
            $table->foreignId('notifiable_id')->constrained('users')->cascadeOnDelete();
            $table->text('data');
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->index(['notifiable_id', 'notifiable_type', 'type', 'created_at'], 'notifications_latest_index');
            $table->index(['notifiable_id', 'notifiable_type', 'type', 'read_at'], 'notifications_unread_index');
            $table->unsignedBigInteger('team_id')->nullable();

            if ($teams) {
                // Never un-scope a team notification if the team is removed.
                $table->foreign('team_id')->references('id')->on('teams')->cascadeOnDelete();
            }

            $table->index(['team_id', 'notifiable_id', 'notifiable_type', 'type', 'created_at'], 'notifications_team_latest');
            $table->index(['team_id', 'notifiable_id', 'notifiable_type', 'type', 'read_at'], 'notifications_team_unread');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notifications');
    }
};
