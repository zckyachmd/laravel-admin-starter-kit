<?php

use App\Platform\Installation\InstallationState;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $teams = config('permission.teams');
        if (! is_bool($teams)) {
            throw new LogicException('Configure permission.teams before creating or adopting the baseline.');
        }

        $ledger = DB::table('migrations')->pluck('migration')->all();
        $tables = array_column(Schema::getTables(), 'name');
        if ($ledger !== [] || array_diff($tables, ['migrations']) !== []) {
            $this->verifyLegacyBaseline($teams, $ledger);

            // Laravel records this baseline in its ledger. No application data or schema is changed.
            return;
        }

        foreach (['0000_01_identity', '0000_02_access', '0000_03_delivery-and-history'] as $domain) {
            (require database_path('baseline/'.$domain.'.php'))->create($teams);
        }
    }

    public function down(): void
    {
        throw new LogicException('The application baseline is forward-only. Restore a verified paired backup.');
    }

    /** @param list<string> $ledger */
    private function verifyLegacyBaseline(bool $teams, array $ledger): void
    {
        $expected = array_map(static fn (string $file): string => basename($file, '.php'),
            glob(database_path('legacy-migrations/*.php')) ?: []);
        if ($expected === [] || array_diff($expected, $ledger) !== [] || array_diff($ledger, $expected) !== []
            || count($ledger) !== count($expected)) {
            throw new LogicException('Cannot adopt the baseline: complete legacy migrations through 000072 first, or restore the pre-install backup.');
        }

        $shape = require database_path('baseline/legacy-shape.php');
        foreach ($shape['common'] + $shape[$teams ? 'on' : 'off'] as $table => $spec) {
            if (! Schema::hasColumns($table, $spec['columns'])) {
                throw new LogicException("Cannot adopt the baseline: missing legacy columns in {$table}.");
            }
            foreach ($spec['keys'] as [$columns, $type]) {
                if (! Schema::hasIndex($table, $columns, $type === 'index' ? null : $type)) {
                    throw new LogicException("Cannot adopt the baseline: missing legacy index in {$table}.");
                }
            }
            $foreign = array_map(static fn (array $key): array => [
                $key['columns'], $key['foreign_table'], $key['foreign_columns'], strtolower($key['on_delete']),
            ], Schema::getForeignKeys($table));
            foreach ($spec['foreign'] as $key) {
                if (! in_array($key, $foreign, true)) {
                    throw new LogicException("Cannot adopt the baseline: missing legacy foreign key in {$table}.");
                }
            }
        }

        $state = InstallationState::read();
        if (($state === null && InstallationState::query()->exists()) || ($state !== null && $state->permission_teams !== $teams)
            || Schema::hasTable('teams') !== $teams || Schema::hasTable('team_memberships') !== $teams
            || Schema::hasColumn('model_has_roles', 'team_id') !== $teams
            || Schema::hasColumn('model_has_permissions', 'team_id') !== $teams) {
            throw new LogicException('Cannot adopt the baseline: legacy Teams mode does not match configuration.');
        }
    }
};
