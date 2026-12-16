<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('portal_teams')) {
            return;
        }

        Schema::table('portal_teams', static function (Blueprint $table): void {
            $table->timestamp('archived_at')->nullable();
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('portal_teams')) {
            return;
        }

        if (DB::table('portal_teams')->whereNotNull('archived_at')->exists()) {
            throw new RuntimeException('Removing team archival would reactivate archived teams.');
        }

        Schema::table('portal_teams', static function (Blueprint $table): void {
            $table->dropColumn('archived_at');
        });
    }
};
