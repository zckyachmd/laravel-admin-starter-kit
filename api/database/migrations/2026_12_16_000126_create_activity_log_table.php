<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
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
    }

    public function down(): void
    {
        Schema::dropIfExists('activity_log');
    }
};
