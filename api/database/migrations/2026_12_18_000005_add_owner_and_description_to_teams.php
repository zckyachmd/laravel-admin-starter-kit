<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('teams')) {
            Schema::table('teams', function (Blueprint $table): void {
                $table->foreignUuid('owner_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->index('owner_user_id');
                $table->text('description')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('teams')) {
            Schema::table('teams', function (Blueprint $table): void {
                $table->dropForeign(['owner_user_id']);
                $table->dropIndex(['owner_user_id']);
                $table->dropColumn(['owner_user_id', 'description']);
            });
        }
    }
};
