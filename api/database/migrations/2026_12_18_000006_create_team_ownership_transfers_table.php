<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('teams')) {
            Schema::create('team_ownership_transfers', function (Blueprint $table): void {
                $table->foreignUuid('team_id')->primary()->constrained('teams')->cascadeOnDelete();
                $table->uuid('id')->unique();
                $table->foreignUuid('owner_id')->constrained('users')->cascadeOnDelete();
                $table->foreignUuid('recipient_id')->constrained('users')->cascadeOnDelete();
                $table->timestamp('expires_at');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('team_ownership_transfers');
    }
};
