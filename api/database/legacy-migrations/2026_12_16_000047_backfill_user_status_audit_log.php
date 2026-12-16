<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            DB::table('user_status_audits')->chunkById(200, static function ($rows): void {
                $imports = [];
                foreach ($rows as $row) {
                    $before = (bool) $row->old_is_disabled;
                    $after = (bool) $row->new_is_disabled;
                    if ($before === $after || $row->actor_id < 1 || $row->target_id < 1) {
                        throw new LogicException("Invalid user_status_audits row {$row->id}.");
                    }
                    $imports[] = [
                        'legacy_source' => 'user_status_audits',
                        'legacy_id' => $row->id,
                        'log_name' => 'portal_audit',
                        'event' => 'user_status_changed',
                        'description' => 'User status changed',
                        'causer_id' => $row->actor_id,
                        'causer_type' => 'App\\Models\\User',
                        'subject_id' => $row->target_id,
                        'subject_type' => 'App\\Models\\User',
                        'attribute_changes' => json_encode([
                            'old' => ['is_disabled' => $before],
                            'attributes' => ['is_disabled' => $after],
                        ], JSON_THROW_ON_ERROR),
                        'created_at' => $row->created_at,
                        'updated_at' => $row->created_at,
                    ];
                }
                DB::table('audit_log')->upsert($imports, ['legacy_source', 'legacy_id'], ['legacy_id']);
            });
        });
    }

    public function down(): void
    {
        // Retain the imported audit history and all post-cutover events.
    }
};
