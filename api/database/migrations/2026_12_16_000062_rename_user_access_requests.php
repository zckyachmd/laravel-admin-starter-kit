<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->rename('portal_access_requests', 'user_access_requests');
    }

    public function down(): void
    {
        $this->rename('user_access_requests', 'portal_access_requests');
    }

    private function rename(string $from, string $to): void
    {
        $hasSource = Schema::hasTable($from);
        $hasDestination = Schema::hasTable($to);
        if ($hasSource === $hasDestination) {
            throw new LogicException('Cannot rename the access-request table: source and destination are ambiguous.');
        }

        $this->assertSchema($hasSource ? $from : $to);

        // MySQL may commit DDL before the migration ledger is written.
        if ($hasSource) {
            Schema::rename($from, $to);
        }
    }

    private function assertSchema(string $table): void
    {
        $columns = Schema::getColumnListing($table);
        sort($columns);
        $foreignKeys = Schema::getForeignKeys($table);
        $teams = Schema::hasTable('teams');
        if ($columns !== ['id', 'pending_user_id', 'reason', 'requested_at', 'resolved_at', 'scope_key', 'team_id', 'user_id']
            || ! Schema::hasIndex($table, ['id'], 'primary')
            || ! Schema::hasIndex($table, ['scope_key', 'pending_user_id'], 'unique')
            || Schema::hasIndex($table, ['pending_user_id'], 'unique')
            || ! Schema::hasIndex($table, ['team_id', 'resolved_at', 'id'])
            || ! Schema::hasIndex($table, ['user_id', 'id'])
            || ! Schema::hasIndex($table, ['resolved_at', 'id'])
            || count($foreignKeys) !== ($teams ? 2 : 1)
            || ! $this->hasForeignKey($foreignKeys, 'user_id', 'users', 'cascade')
            || ($teams && ! $this->hasForeignKey($foreignKeys, 'team_id', 'teams', 'restrict'))) {
            throw new LogicException('Cannot rename the access-request table: unexpected request schema.');
        }
    }

    /** @param list<array<string, mixed>> $keys */
    private function hasForeignKey(array $keys, string $column, string $target, string $onDelete): bool
    {
        foreach ($keys as $key) {
            if ($key['columns'] === [$column] && $key['foreign_table'] === $target
                && $key['foreign_columns'] === ['id'] && $key['on_delete'] === $onDelete) {
                return true;
            }
        }

        return false;
    }
};
