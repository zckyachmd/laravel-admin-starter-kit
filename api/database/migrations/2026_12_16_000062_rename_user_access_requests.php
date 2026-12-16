<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::rename('portal_access_requests', 'user_access_requests');
    }

    public function down(): void
    {
        Schema::rename('user_access_requests', 'portal_access_requests');
    }
};
