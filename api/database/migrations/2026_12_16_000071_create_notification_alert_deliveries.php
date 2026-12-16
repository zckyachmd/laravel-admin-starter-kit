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

        // MySQL may have committed CREATE TABLE before adding the foreign key.
        // Leave the legacy alert column intact if the new ledger is incomplete.
        $hasCascade = collect(Schema::getForeignKeys('notification_alert_deliveries'))->contains(
            fn (array $key): bool => $key['columns'] === ['notification_id'] && $key['foreign_table'] === 'notifications'
                && $key['foreign_columns'] === ['id'] && strtolower($key['on_delete'] ?? '') === 'cascade',
        );
        if (! Schema::hasColumns('notification_alert_deliveries', ['notification_id', 'recipient_key', 'channel'])
            || ! Schema::hasIndex('notification_alert_deliveries', ['notification_id', 'recipient_key'], 'primary') || ! $hasCascade) {
            throw new DomainException('Notification alert ledger is incomplete; restore its schema before retrying the migration.');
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
