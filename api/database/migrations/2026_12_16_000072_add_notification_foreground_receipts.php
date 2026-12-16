<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('notification_alert_deliveries', function (Blueprint $table): void {
            $table->char('receipt_hash', 64)->nullable();
            $table->timestamp('lease_expires_at')->nullable();
        });
    }

    public function down(): void
    {
        // Old workers would treat an unacknowledged reservation as final.
        DB::table('notification_alert_deliveries')->where('channel', 'reserved')->delete();

        Schema::table('notification_alert_deliveries', function (Blueprint $table): void {
            $table->dropColumn(['receipt_hash', 'lease_expires_at']);
        });
    }
};
