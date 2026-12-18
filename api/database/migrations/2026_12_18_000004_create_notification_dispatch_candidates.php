<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notification_dispatch_candidates', function (Blueprint $table): void {
            $table->foreignUuid('dispatch_id')->constrained('notification_dispatches')->cascadeOnDelete();
            $table->uuid('user_id');
            $table->primary(['dispatch_id', 'user_id']);
        });

        Schema::table('notification_dispatches', function (Blueprint $table): void {
            $table->dropColumn('max_user_id');
        });
    }

    public function down(): void
    {
        Schema::table('notification_dispatches', function (Blueprint $table): void {
            $table->uuid('max_user_id')->nullable();
        });

        Schema::dropIfExists('notification_dispatch_candidates');
    }
};
