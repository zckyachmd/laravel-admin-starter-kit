<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->rename('account_preferences', 'user_preferences');
    }

    public function down(): void
    {
        $this->rename('user_preferences', 'account_preferences');
    }

    private function rename(string $from, string $to): void
    {
        $sourceExists = Schema::hasTable($from);
        $destinationExists = Schema::hasTable($to);

        // The table rename can commit before Laravel records the migration.
        if (! $sourceExists && $destinationExists) {
            return;
        }

        if (! $sourceExists || $destinationExists) {
            throw new LogicException('Expected exactly one preference table before the schema rename.');
        }

        Schema::rename($from, $to);
    }
};
