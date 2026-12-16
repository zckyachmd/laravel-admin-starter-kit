<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('settings')->where('group', 'onboarding')->where('name', 'member_invitations')->delete();
        Schema::dropIfExists('member_invitations');
    }

    public function down(): void
    {
        throw new LogicException('Retired account invitation data cannot be reconstructed without a verified database backup.');
    }
};
