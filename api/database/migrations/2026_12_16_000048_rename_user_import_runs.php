<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::rename('user_import_audits', 'user_import_runs');
    }

    public function down(): void
    {
        Schema::rename('user_import_runs', 'user_import_audits');
    }
};
