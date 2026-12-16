<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('user_import_runs');
    }

    public function down(): void
    {
        throw new LogicException('Retired user import history cannot be reconstructed without a verified database backup.');
    }
};
