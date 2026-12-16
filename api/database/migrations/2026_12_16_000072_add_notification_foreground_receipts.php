<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $receiptExists = Schema::hasColumn('notification_alert_deliveries', 'receipt_hash');
        $leaseExists = Schema::hasColumn('notification_alert_deliveries', 'lease_expires_at');
        if (! $receiptExists || ! $leaseExists) {
            Schema::table('notification_alert_deliveries', function (Blueprint $table) use ($receiptExists, $leaseExists): void {
                if (! $receiptExists) {
                    $table->char('receipt_hash', 64)->nullable();
                }
                if (! $leaseExists) {
                    $table->timestamp('lease_expires_at')->nullable();
                }
            });
        }
    }

    public function down(): void
    {
        // Old workers would treat an unacknowledged reservation as final.
        DB::table('notification_alert_deliveries')->where('channel', 'reserved')->delete();

        $existing = array_values(array_filter(
            ['receipt_hash', 'lease_expires_at'],
            static fn (string $column): bool => Schema::hasColumn('notification_alert_deliveries', $column),
        ));
        if ($existing !== []) {
            Schema::table('notification_alert_deliveries', fn (Blueprint $table) => $table->dropColumn($existing));
        }
    }
};
