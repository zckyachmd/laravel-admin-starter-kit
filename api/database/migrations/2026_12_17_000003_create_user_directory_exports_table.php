<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_directory_exports', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // Keep the cleanup record when an account is deleted.
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('format', 4);
            $table->string('status', 8);
            $table->text('filters');
            $table->string('query_key', 64);
            $table->string('request_id', 128);
            $table->string('locale', 2);
            $table->unsignedInteger('row_count')->nullable();
            $table->string('failure', 16)->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
            $table->index(['user_id', 'status', 'query_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_directory_exports');
    }
};
