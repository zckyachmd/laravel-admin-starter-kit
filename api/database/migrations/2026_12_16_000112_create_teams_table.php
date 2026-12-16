<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (config('permission.teams') !== true) {
            return;
        }

        Schema::create('teams', static function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique('portal_teams_slug_unique');
            $table->string('name');
            $table->timestamps();
            $table->timestamp('archived_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('teams');
    }
};
