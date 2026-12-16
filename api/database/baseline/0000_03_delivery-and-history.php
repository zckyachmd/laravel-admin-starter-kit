<?php

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class
{
    public function create(bool $teams): void
    {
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

        Schema::create('notification_dispatches', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('cursor')->default(0);
            $table->unsignedBigInteger('max_user_id')->nullable();
            $table->timestamp('created_at');
            $table->unsignedBigInteger('team_id')->nullable();
            $table->unsignedBigInteger('initiator_user_id')->nullable();
        });

        Schema::create('notification_alert_deliveries', function (Blueprint $table): void {
            $table->foreignUuid('notification_id')->constrained('notifications')->cascadeOnDelete();
            $table->char('recipient_key', 64);
            $table->string('channel', 16);
            $table->primary(['notification_id', 'recipient_key'], 'notification_alert_deliveries_target');
            $table->char('receipt_hash', 64)->nullable();
            $table->timestamp('lease_expires_at')->nullable();
        });

        Schema::create('web_push_subscriptions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('endpoint_hash', 64)->unique();
            $table->text('endpoint');
            $table->text('p256dh');
            $table->text('auth');
            $table->char('vapid_fingerprint', 64);
            $table->dateTime('expires_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'vapid_fingerprint']);
        });

        Schema::create('activity_log', function (Blueprint $table) {
            $table->id();
            $table->string('log_name');
            $table->text('description');
            $table->nullableMorphs('subject', 'subject');
            $table->string('event')->nullable();
            $table->nullableMorphs('causer', 'causer');
            $table->json('attribute_changes')->nullable();
            $table->json('properties')->nullable();
            $table->timestamps();
            $table->index(['log_name', 'event', 'id']);
            $table->unsignedBigInteger('team_id')->nullable();
            $table->index(['team_id', 'log_name', 'event', 'id'], 'activity_log_team_events');
        });

        Schema::create('audit_log', function (Blueprint $table): void {
            $table->id();
            $table->string('log_name');
            $table->text('description');
            $table->nullableMorphs('subject');
            $table->string('event')->nullable();
            $table->nullableMorphs('causer');
            $table->json('attribute_changes')->nullable();
            $table->json('properties')->nullable();
            $table->timestamps();
            $table->string('legacy_source', 64)->nullable();
            $table->unsignedBigInteger('legacy_id')->nullable();
            $table->unique(['legacy_source', 'legacy_id']);
            $table->index(['created_at', 'id']);
            $table->unsignedBigInteger('team_id')->nullable();
            $table->index(['team_id', 'log_name', 'created_at', 'id'], 'audit_log_team_recent');
        });
    }
};
