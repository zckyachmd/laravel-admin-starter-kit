<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_preferences', function (Blueprint $table): void {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->primary('user_id');
            $table->enum('locale', ['en', 'id']);
            $table->enum('theme', ['system', 'light', 'dark']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_preferences');
    }
};
