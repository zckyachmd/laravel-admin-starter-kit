<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portal_role_definition_audits', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('actor_id');
            $table->unsignedBigInteger('role_id');
            $table->string('action', 12);
            $table->unsignedSmallInteger('old_permission_count')->nullable();
            $table->unsignedSmallInteger('new_permission_count');
            $table->boolean('name_changed');
            $table->boolean('permissions_changed');
            $table->timestamp('created_at');
            $table->index(['role_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portal_role_definition_audits');
    }
};
