<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('notification_alert_deliveries')) {
            Schema::create('notification_alert_deliveries', function (Blueprint $table): void {
                $table->foreignUuid('notification_id')->constrained('notifications')->cascadeOnDelete();
                $table->char('recipient_key', 64);
                $table->string('channel', 16);
                $table->primary(['notification_id', 'recipient_key'], 'notification_alert_deliveries_target');
            });
        }

        if (Schema::hasColumn('notifications', 'alert_channel')) {
            Schema::table('notifications', function (Blueprint $table): void {
                $table->dropColumn('alert_channel');
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasColumn('notifications', 'alert_channel')) {
            Schema::table('notifications', function (Blueprint $table): void {
                $table->string('alert_channel', 16)->nullable();
            });
        }

        Schema::dropIfExists('notification_alert_deliveries');
    }
};
