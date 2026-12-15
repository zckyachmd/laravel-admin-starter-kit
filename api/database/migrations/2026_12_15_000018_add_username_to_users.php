<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            // Match SQLite's exact comparison after application-level ASCII normalization.
            $mysql = Schema::getConnection()->getDriverName() === 'mysql';
            $table->string('username', 32)->nullable()->unique()
                ->charset($mysql ? 'ascii' : null)->collation($mysql ? 'ascii_bin' : null);
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropUnique(['username']);
            $table->dropColumn('username');
        });
    }
};
