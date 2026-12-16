<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->timestamps();
            $table->boolean('is_admin')->default(false);
            $table->boolean('is_disabled')->default(false);
            $table->text('two_factor_secret')->nullable();
            $table->text('two_factor_recovery_codes')->nullable();
            $table->timestamp('two_factor_confirmed_at')->nullable();
            $table->boolean('requires_setup')->default(false);
            // Match SQLite's exact comparison after application-level ASCII normalization.
            $mysql = Schema::getConnection()->getDriverName() === 'mysql';
            $table->string('username', 32)->nullable()->unique()
                ->charset($mysql ? 'ascii' : null)->collation($mysql ? 'ascii_bin' : null);
            $table->string('avatar_key', 32)->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('users');
    }
};
