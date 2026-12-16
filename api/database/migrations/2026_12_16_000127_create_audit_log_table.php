<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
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
            $table->index(['created_at', 'id']);
            $table->unsignedBigInteger('team_id')->nullable();
            $table->index(['team_id', 'log_name', 'created_at', 'id'], 'audit_log_team_recent');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_log');
    }
};
