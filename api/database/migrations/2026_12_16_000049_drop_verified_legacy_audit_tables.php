<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const string CREATION = 'console_user_creation_audits';

    private const array EMPTY_ONLY = [
        'console_user_two_factor_reset_audits', 'user_role_audits',
        'portal_role_definition_audits', 'portal_role_assignment_audits', 'user_status_audits',
    ];

    public function up(): void
    {
        // Deployment must have paused the old writers before running this migration.
        $drops = [];
        if (Schema::hasTable(self::CREATION)) {
            DB::table(self::CREATION)->chunkById(250, function ($rows): void {
                $copies = DB::table('audit_log')->where('legacy_source', self::CREATION)
                    ->whereIn('legacy_id', $rows->pluck('id'))->get()->keyBy('legacy_id');
                foreach ($rows as $row) {
                    if (! $this->matches($row, $copies->get($row->id))) {
                        throw new LogicException("Legacy console creation audit #{$row->id} does not match its canonical copy.");
                    }
                }
            });
            $drops[] = self::CREATION;
        }
        foreach (self::EMPTY_ONLY as $table) {
            if (Schema::hasTable($table) && ! DB::table($table)->exists()) {
                $drops[] = $table;
            }
        }
        if ($drops === []) {
            return;
        }

        if (DB::connection()->getDriverName() === 'mysql') {
            $grammar = DB::connection()->getQueryGrammar();
            DB::statement('DROP TABLE '.implode(', ', array_map($grammar->wrapTable(...), $drops)));

            return;
        }

        DB::transaction(static function () use ($drops): void {
            foreach ($drops as $table) {
                Schema::drop($table);
            }
        });
    }

    public function down(): void
    {
        throw new LogicException('Legacy audit cleanup is irreversible. Restore the deployment backup before reverting to legacy writers.');
    }

    private function matches(object $source, ?object $copy): bool
    {
        if ($copy === null || ! in_array($source->first_admin, [0, 1, '0', '1', false, true], true)) {
            return false;
        }
        $firstAdmin = (bool) $source->first_admin;
        $properties = is_string($copy->properties) ? json_decode($copy->properties, true) : null;
        $changes = is_string($copy->attribute_changes) ? json_decode($copy->attribute_changes) : null;
        $emptyChanges = (is_array($changes) && $changes === []) || ($changes instanceof stdClass && (array) $changes === []);
        $validActor = $source->actor_id === null || $this->id($source->actor_id);
        $stamp = $source->created_at;
        $date = is_string($stamp) ? DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $stamp, new DateTimeZone('UTC')) : false;

        return $validActor && $this->id($source->user_id) && $firstAdmin === ($source->actor_id === null)
            && $date !== false && $date->format('Y-m-d H:i:s') === $stamp
            && $copy->legacy_source === self::CREATION && (string) $copy->legacy_id === (string) $source->id
            && $copy->log_name === 'portal_audit' && $copy->event === 'console_user_created'
            && $copy->description === 'Console user created'
            && $copy->causer_type === ($firstAdmin ? null : 'App\\Models\\User')
            && ($firstAdmin ? $copy->causer_id === null : (string) $copy->causer_id === (string) $source->actor_id)
            && $copy->subject_type === 'App\\Models\\User' && (string) $copy->subject_id === (string) $source->user_id
            && $properties === ['first_admin' => $firstAdmin] && $emptyChanges
            && $copy->created_at === $stamp && $copy->updated_at === $stamp;
    }

    private function id(mixed $value): bool
    {
        return (is_string($value) || is_int($value)) && preg_match('/\A[1-9][0-9]{0,19}\z/', (string) $value) === 1;
    }
};
