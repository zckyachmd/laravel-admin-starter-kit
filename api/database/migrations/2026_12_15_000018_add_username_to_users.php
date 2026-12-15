<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $username = $table->string('username', 32)->nullable()->unique();
            if (Schema::getConnection()->getDriverName() === 'mysql') {
                // Match SQLite's exact comparison after application-level ASCII normalization.
                $username->charset('ascii')->collation('ascii_bin');
            }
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
