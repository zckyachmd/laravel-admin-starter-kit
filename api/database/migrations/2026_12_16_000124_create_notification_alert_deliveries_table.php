<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('notification_alert_deliveries', function (Blueprint $table): void {
            $table->foreignUuid('notification_id')->constrained('notifications')->cascadeOnDelete();
            $table->char('recipient_key', 64);
            $table->string('channel', 16);
            $table->primary(['notification_id', 'recipient_key'], 'notification_alert_deliveries_target');
            $table->char('receipt_hash', 64)->nullable();
            $table->timestamp('lease_expires_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notification_alert_deliveries');
    }
};
