<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->rename('portal_notification_dispatches', 'notification_dispatches');
    }

    public function down(): void
    {
        $this->rename('notification_dispatches', 'portal_notification_dispatches');
    }

    private function rename(string $from, string $to): void
    {
        $sourceExists = Schema::hasTable($from);
        $destinationExists = Schema::hasTable($to);

        // The rename can commit before the migration is recorded.
        if (! $sourceExists && $destinationExists) {
            return;
        }

        if (! $sourceExists || $destinationExists) {
            throw new LogicException('Expected exactly one notification dispatch table before the schema rename.');
        }

        Schema::rename($from, $to);
    }
};
