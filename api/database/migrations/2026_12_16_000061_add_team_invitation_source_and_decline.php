<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('team_invitations')) {
            Schema::table('team_invitations', function (Blueprint $table): void {
                $table->boolean('issued_by_instance')->default(false);
                $table->timestamp('declined_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('team_invitations')) {
            Schema::table('team_invitations', function (Blueprint $table): void {
                $table->dropColumn(['issued_by_instance', 'declined_at']);
            });
        }
    }
};
