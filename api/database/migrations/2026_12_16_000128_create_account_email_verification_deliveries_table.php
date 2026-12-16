<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_email_verification_deliveries', static function (Blueprint $table): void {
            $table->foreignId('user_id')->primary()->constrained('account_email_verifications', 'user_id')->cascadeOnDelete();
            $table->char('digest', 64);
            $table->timestamp('expires_at')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_email_verification_deliveries');
    }
};
