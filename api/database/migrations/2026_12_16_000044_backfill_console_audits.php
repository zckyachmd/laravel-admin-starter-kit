<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            foreach ([
                'console_user_creation_audits' => ['console_user_created', 'Console user created'],
                'console_user_two_factor_reset_audits' => ['console_user_two_factor_reset', 'Console user two-factor authentication reset'],
                'user_role_audits' => ['admin_role_granted', 'Admin role granted'],
            ] as $source => [$event, $description]) {
                DB::table($source)->chunkById(250, function ($rows) use ($source, $event, $description): void {
                    $batch = [];
                    foreach ($rows as $row) {
                        $creation = $source === 'console_user_creation_audits';
                        $grant = $source === 'user_role_audits';
                        $subject = $creation ? $row->user_id : $row->target_id;
                        $actor = $row->actor_id;
                        $stamp = (string) $row->created_at;
                        $time = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $stamp, new DateTimeZone('UTC'));
                        if (! $this->id($subject) || ($actor !== null && ! $this->id($actor))
                            || ($actor === null && ! $creation) || $time === false || $time->format('Y-m-d H:i:s') !== $stamp) {
                            throw new LogicException("Invalid console audit row {$source} #{$row->id}.");
                        }

                        $properties = $creation ? ['first_admin' => $this->flag($row->first_admin)] : [];
                        if ($creation && $properties['first_admin'] !== ($actor === null)) {
                            throw new LogicException("Invalid console creation actor #{$row->id}.");
                        }

                        $changes = $grant ? ['old' => ['is_admin' => $this->flag($row->old_is_admin)],
                            'attributes' => ['is_admin' => $this->flag($row->new_is_admin)]] : [];
                        if ($grant && ($changes['old']['is_admin'] || ! $changes['attributes']['is_admin'])) {
                            throw new LogicException("Invalid legacy Admin grant #{$row->id}.");
                        }

                        $batch[] = [
                            'legacy_source' => $source, 'legacy_id' => $row->id, 'log_name' => 'portal_audit',
                            'event' => $event, 'description' => $description,
                            'causer_type' => $actor === null ? null : 'App\\Models\\User', 'causer_id' => $actor,
                            'subject_type' => 'App\\Models\\User', 'subject_id' => $subject,
                            'attribute_changes' => json_encode($changes, JSON_THROW_ON_ERROR),
                            'properties' => json_encode($properties, JSON_THROW_ON_ERROR),
                            'created_at' => $stamp, 'updated_at' => $stamp,
                        ];
                    }
                    DB::table('audit_log')->upsert($batch, ['legacy_source', 'legacy_id'], ['legacy_id']);
                });
            }
        });
    }

    public function down(): void
    {
        // History and the original sources remain intact, including newer native rows.
    }

    private function id(mixed $id): bool
    {
        return (is_string($id) || is_int($id)) && preg_match('/\A[1-9][0-9]{0,19}\z/', (string) $id) === 1;
    }

    private function flag(mixed $flag): bool
    {
        if (! in_array($flag, [0, 1, '0', '1', false, true], true)) {
            throw new LogicException('Invalid legacy console audit boolean.');
        }

        return (bool) $flag;
    }
};
