<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notification_dispatches', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('cursor')->default(0);
            $table->unsignedBigInteger('max_user_id')->nullable();
            $table->timestamp('created_at');
            $table->unsignedBigInteger('team_id')->nullable();
            $table->unsignedBigInteger('initiator_user_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notification_dispatches');
    }
};
