<?php

use App\Jobs\Users\PurgeUserDirectoryExport;
use App\Models\Team;
use App\Models\User;
use Illuminate\Database\Connection;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    public $withinTransaction = false;

    /** @return array<string, array<string, string>> */
    private function columns(): array
    {
        $role = config('permission.table_names.roles');
        $pivotPermission = config('permission.table_names.model_has_permissions');
        $pivotRole = config('permission.table_names.model_has_roles');
        $model = config('permission.column_names.model_morph_key');
        $team = config('permission.column_names.team_foreign_key');
        $columns = [
            'users' => ['id' => 'user'],
            'teams' => ['id' => 'team'],
            'sessions' => ['user_id' => 'user'],
            'user_preferences' => ['user_id' => 'user'],
            'passkeys' => ['user_id' => 'user'],
            'account_email_verifications' => ['user_id' => 'user'],
            'account_email_verification_deliveries' => ['user_id' => 'user'],
            'team_memberships' => ['team_id' => 'team', 'user_id' => 'user'],
            $role => [$team => 'team'],
            $pivotPermission => [$team => 'team', $model => 'pivot'],
            $pivotRole => [$team => 'team', $model => 'pivot'],
            'platform_role_assignments' => ['user_id' => 'user'],
            'user_access_requests' => ['user_id' => 'user', 'pending_user_id' => 'user', 'team_id' => 'team', 'scope_key' => 'scope'],
            'team_invitations' => ['team_id' => 'team', 'issuer_id' => 'user'],
            'notifications' => ['notifiable_id' => 'user', 'team_id' => 'team'],
            'notification_dispatches' => ['cursor' => 'cursor', 'max_user_id' => 'user', 'team_id' => 'team', 'initiator_user_id' => 'user'],
            'web_push_subscriptions' => ['user_id' => 'user'],
            'activity_log' => ['subject_id' => 'morph', 'causer_id' => 'morph', 'team_id' => 'team'],
            'audit_log' => ['subject_id' => 'morph', 'causer_id' => 'morph', 'team_id' => 'team'],
            'user_directory_exports' => ['user_id' => 'user'],
            'user_factor_recovery_requests' => ['actor_id' => 'user', 'target_id' => 'user'],
        ];
        $schema = DB::connection()->getSchemaBuilder();

        return collect($columns)->mapWithKeys(fn (array $mapping, string $table): array => ! $schema->hasTable($table)
            ? [] : [$table => array_filter($mapping, fn (string $column): bool => $schema->hasColumn($table, $column), ARRAY_FILTER_USE_KEY)])
            ->filter()->all();
    }

    public function up(): void
    {
        $db = DB::connection();
        $driver = $db->getDriverName();
        if (! in_array($driver, ['pgsql', 'sqlite'], true)) {
            throw new RuntimeException('User/team UUID conversion has no supported migration for '.$driver.'.');
        }
        if ($db->transactionLevel() !== 0) {
            throw new RuntimeException('User/team UUID conversion must start outside an open transaction.');
        }
        $schema = $db->getSchemaBuilder();
        $sqlite = $driver === 'sqlite';
        $foreignWasEnabled = $sqlite && (int) $db->selectOne('PRAGMA foreign_keys')->foreign_keys === 1;
        if ($foreignWasEnabled) {
            $schema->disableForeignKeyConstraints();
        }

        try {
            $db->transaction(function () use ($db, $sqlite): void {
                $columns = $this->columns();
                if (! $sqlite) {
                    // Cutover runs with all application/queue writers paused. Lock touched tables as a final guard.
                    $tables = [...array_keys($columns), 'jobs', 'job_batches'];
                    sort($tables);
                    $db->statement('LOCK TABLE '.implode(', ', array_map($this->q(...), $tables)).' IN ACCESS EXCLUSIVE MODE');
                }
                if ($this->hasIncompatibleJobs($db) || $db->table('job_batches')->where('pending_jobs', '>', 0)->whereNull('cancelled_at')->exists() || $db->table('notification_dispatches')->exists()) {
                    throw new RuntimeException('Drain queued jobs, batch metadata, and notification dispatches before UUID conversion.');
                }

                $this->createMap($db, $columns);
                $this->rewriteJsonReferences($db);
                if ($sqlite) {
                    $this->convertSqlite($db, $columns);
                    if ($db->selectOne('PRAGMA foreign_key_check') !== null) {
                        throw new RuntimeException('UUID conversion failed SQLite foreign-key verification.');
                    }
                } else {
                    $this->convertPostgres($db, $columns);
                }
                $db->statement('DROP TABLE uuid_cutover_map');
            });
        } finally {
            if ($foreignWasEnabled) {
                $schema->enableForeignKeyConstraints();
            }
        }
    }

    public function down(): never
    {
        throw new RuntimeException('User/team UUID conversion is irreversible in place; restore the verified pre-cutover database backup.');
    }

    private function q(string $name): string
    {
        if (! preg_match('/\A[a-z_][a-z0-9_]*\z/i', $name)) {
            throw new RuntimeException('Unsupported schema identifier in user/team UUID conversion.');
        }

        return '"'.$name.'"';
    }

    private function literal(Connection $db, string $value): string
    {
        return $db->getPdo()->quote($value);
    }

    private function createMap(Connection $db, array $columns): void
    {
        $db->statement('CREATE TEMP TABLE uuid_cutover_map (kind varchar(4) NOT NULL, old_id bigint NOT NULL, new_id varchar(36) NOT NULL UNIQUE, PRIMARY KEY (kind, old_id))');
        foreach ($columns as $table => $mapping) {
            foreach ($mapping as $column => $type) {
                $kinds = $type === 'morph' || $type === 'pivot' ? ['user', 'team'] : [match ($type) {
                    'scope' => 'team',
                    'cursor' => 'user',
                    default => $type,
                }];
                foreach ($kinds as $kind) {
                    $query = $db->table($table)->select($column)->where($column, '>', 0)->distinct();
                    if ($type === 'morph' || $type === 'pivot') {
                        $discriminator = $type === 'pivot' ? 'model_type' : str_replace('_id', '_type', $column);
                        $query->whereIn($discriminator, $this->morphTypes($kind));
                    }
                    $query->chunkById(500, function ($rows) use ($db, $column, $kind): void {
                        $this->register($db, $kind, $rows->pluck($column)->all());
                    }, $column);
                }
            }
        }
    }

    private function morphTypes(string $kind): array
    {
        return $kind === 'user' ? array_unique([User::class, (new User)->getMorphClass()]) : array_unique([Team::class, (new Team)->getMorphClass()]);
    }

    private function register(Connection $db, string $kind, array $ids): void
    {
        $rows = [];
        foreach ($ids as $id) {
            $rows[] = ['kind' => $kind, 'old_id' => $id, 'new_id' => (string) Str::uuid7()];
        }
        if ($rows !== []) {
            $db->table('uuid_cutover_map')->insertOrIgnore($rows);
        }
    }

    private function hasIncompatibleJobs(Connection $db): bool
    {
        foreach ($db->table('jobs')->select(['id', 'payload', 'reserved_at'])->lazyById() as $job) {
            // Cleanup jobs already carry the stable export UUID. Never deserialize a queued command here.
            $payload = json_decode($job->payload, true);
            if ($job->reserved_at !== null
                || ($payload['displayName'] ?? null) !== PurgeUserDirectoryExport::class
                || ($payload['data']['commandName'] ?? null) !== PurgeUserDirectoryExport::class) {
                return true;
            }
        }

        return false;
    }

    private function rewriteJsonReferences(Connection $db): void
    {
        foreach (['audit_log' => 'properties', 'activity_log' => 'properties', 'user_directory_exports' => 'filters'] as $table => $column) {
            $db->table($table)->select(['id', $column])->whereNotNull($column)->chunkById(500, function ($rows) use ($db, $table, $column): void {
                foreach ($rows as $row) {
                    $encrypted = $table === 'user_directory_exports';
                    $raw = $encrypted ? Crypt::decryptString($row->{$column}) : $row->{$column};
                    $body = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
                    if (! is_array($body)) {
                        continue;
                    }
                    $changed = false;
                    foreach (['team_id' => 'team'] as $field => $kind) {
                        $id = $body[$field] ?? null;
                        if ((! is_int($id) && ! (is_string($id) && ctype_digit($id))) || (int) $id < 1) {
                            continue;
                        }
                        $this->register($db, $kind, [$id]);
                        $body[$field] = $db->table('uuid_cutover_map')->where('kind', $kind)->where('old_id', $id)->value('new_id');
                        $changed = true;
                    }
                    if ($changed) {
                        $json = json_encode($body, JSON_THROW_ON_ERROR);
                        $db->table($table)->where('id', $row->id)->update([$column => $encrypted ? Crypt::encryptString($json) : $json]);
                    }
                }
            });
        }
    }

    private function expression(Connection $db, string $column, string $type, bool $sqlite): string
    {
        $ref = ($sqlite ? 'legacy.' : '').$this->q($column);
        $lookup = static fn (string $kind): string => $sqlite
            ? "(SELECT new_id FROM uuid_cutover_map WHERE kind = '$kind' AND old_id = $ref)"
            : "pg_temp.uuid_cutover_lookup('$kind', $ref)";
        if ($type === 'morph' || $type === 'pivot') {
            $discriminator = ($sqlite ? 'legacy.' : '').$this->q($type === 'pivot' ? 'model_type' : str_replace('_id', '_type', $column));
            $match = fn (string $kind): string => implode(', ', array_map(fn (string $value): string => $this->literal($db, $value), $this->morphTypes($kind)));

            return "CASE WHEN $discriminator IN (".$match('user').') THEN '.$lookup('user')
                ." WHEN $discriminator IN (".$match('team').') THEN '.$lookup('team')
                ." ELSE CAST($ref AS varchar(36)) END";
        }

        return match ($type) {
            'scope' => "CASE WHEN $ref = 0 THEN 'application' ELSE ".$lookup('team').' END',
            'cursor' => "CASE WHEN $ref = 0 THEN NULL ELSE ".$lookup('user').' END',
            default => $lookup($type),
        };
    }

    private function columnType(string $type, bool $sqlite): string
    {
        return $sqlite || in_array($type, ['scope', 'morph', 'pivot'], true) ? 'varchar(36)' : 'uuid';
    }

    private function convertPostgres(Connection $db, array $columns): void
    {
        $db->unprepared('CREATE FUNCTION pg_temp.uuid_cutover_lookup(wanted varchar, legacy bigint) RETURNS varchar LANGUAGE sql STABLE STRICT AS $$ SELECT new_id FROM uuid_cutover_map WHERE kind = wanted AND old_id = legacy $$');
        $affected = array_keys($columns);
        $constraints = $db->select("SELECT conrelid::regclass::text AS table_name, conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype = 'f' AND (conrelid IN (SELECT oid FROM pg_class WHERE relnamespace = current_schema()::regnamespace AND relname = ANY(?::text[])) OR confrelid IN (SELECT oid FROM pg_class WHERE relnamespace = current_schema()::regnamespace AND relname = ANY(?::text[]))) ORDER BY oid", [
            '{'.implode(',', $affected).'}', '{'.implode(',', $affected).'}',
        ]);
        foreach ($constraints as $constraint) {
            $db->statement('ALTER TABLE '.$this->q($constraint->table_name).' DROP CONSTRAINT '.$this->q($constraint->name));
        }
        foreach ($columns as $table => $mapping) {
            $target = 'ALTER TABLE '.$this->q($table).' ALTER COLUMN ';
            foreach ($mapping as $column => $type) {
                $id = $this->q($column);
                if ($column === 'id' || in_array($type, ['scope', 'cursor'], true)) {
                    $db->statement($target.$id.' DROP DEFAULT');
                }
                $columnType = $this->columnType($type, false);
                $db->statement($target.$id.' TYPE '.$columnType.' USING ('.$this->expression($db, $column, $type, false).')::'.$columnType);
                if ($type === 'scope') {
                    $db->statement($target.$id." SET DEFAULT 'application'");
                }
                if ($type === 'cursor') {
                    $db->statement($target.$id.' DROP NOT NULL');
                }
            }
        }
        foreach ($constraints as $constraint) {
            $db->statement('ALTER TABLE '.$this->q($constraint->table_name).' ADD CONSTRAINT '.$this->q($constraint->name).' '.$constraint->definition);
        }
        $db->statement('DROP FUNCTION pg_temp.uuid_cutover_lookup(varchar, bigint)');
    }

    private function convertSqlite(Connection $db, array $columns): void
    {
        foreach ($columns as $table => $mapping) {
            $entry = $db->selectOne("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", [$table]);
            $sql = $entry?->sql;
            if (! is_string($sql) || ! str_starts_with($sql, 'CREATE TABLE '.$this->q($table))) {
                throw new RuntimeException('Unexpected SQLite definition for '.$table.'.');
            }
            $new = 'uuid_cutover_'.$table;
            $sql = 'CREATE TABLE '.$this->q($new).substr($sql, strlen('CREATE TABLE '.$this->q($table)));
            foreach ($mapping as $column => $type) {
                $pattern = '/(?<=[,(])\s*'.preg_quote($this->q($column), '/').'\s+(?:integer|bigint)\b[^,)]*/i';
                $sql = preg_replace_callback($pattern, function (array $matches) use ($column, $type): string {
                    $definition = preg_replace('/\b(?:integer|bigint)\b/i', $this->columnType($type, true), $matches[0], 1);
                    if ($column === 'id') {
                        $definition = preg_replace('/\s+autoincrement\b/i', '', $definition);
                        $definition = preg_replace('/\bprimary\s+key\b(?:\s+not\s+null)?/i', 'primary key not null', $definition);
                    }
                    if ($type === 'scope' || $type === 'cursor') {
                        $definition = preg_replace("/\s+default\s+['\"]?0['\"]?/i", '', $definition);
                        $definition = $type === 'scope' ? $definition." default 'application'" : preg_replace('/\s+not\s+null\b/i', '', $definition);
                    }

                    return $definition;
                }, $sql, 1, $count);
                if ($count !== 1) {
                    throw new RuntimeException("Cannot convert SQLite column $table.$column.");
                }
            }
            $dependent = $db->select("SELECT sql FROM sqlite_master WHERE type IN ('index','trigger') AND tbl_name = ? AND sql IS NOT NULL", [$table]);
            $names = array_column($db->select('PRAGMA table_info('.$this->q($table).')'), 'name');
            $quoted = implode(', ', array_map($this->q(...), $names));
            $values = implode(', ', array_map(fn (string $column): string => isset($mapping[$column])
                ? $this->expression($db, $column, $mapping[$column], true) : 'legacy.'.$this->q($column), $names));
            $db->statement($sql);
            $db->statement('INSERT INTO '.$this->q($new).' ('.$quoted.') SELECT '.$values.' FROM '.$this->q($table).' AS legacy');
            $db->statement('DROP TABLE '.$this->q($table));
            $db->statement('ALTER TABLE '.$this->q($new).' RENAME TO '.$this->q($table));
            foreach ($dependent as $item) {
                $db->statement($item->sql);
            }
        }
    }
};
