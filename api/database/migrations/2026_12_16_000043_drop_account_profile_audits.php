<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('account_profile_audits');
    }

    public function down(): void
    {
        // Restore compatibility with old code, not the intentionally retired rows.
        Schema::create('account_profile_audits', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_id');
            $table->timestamp('created_at');
            $table->index(['created_at', 'id']);
        });
    }
};
