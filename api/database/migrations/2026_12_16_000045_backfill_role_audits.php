<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    private const string USER_TYPE = 'App\\Models\\User';

    public function up(): void
    {
        DB::transaction(function (): void {
            $this->copy('portal_role_assignment_audits', function (object $row): array {
                $assigned = $this->flag($row->assigned);

                return $this->entry(
                    'portal_role_assignment_audits', $row, 'portal_role_assignment_changed', 'Portal role assignment changed',
                    'assigned', ! $assigned, $assigned, [], $row->target_id,
                );
            });

            $this->copy('portal_role_definition_audits', function (object $row): array {
                $action = $row->action;
                if (! in_array($action, ['created', 'updated'], true)) {
                    throw new LogicException("Invalid role definition audit action on row {$row->id}.");
                }

                return $this->entry(
                    'portal_role_definition_audits', $row, 'portal_role_definition_'.$action, 'Portal role definition '.$action,
                    'permission_count', $row->old_permission_count === null ? null : (int) $row->old_permission_count,
                    (int) $row->new_permission_count,
                    ['name_changed' => $this->flag($row->name_changed), 'permissions_changed' => $this->flag($row->permissions_changed)],
                );
            });
        });
    }

    public function down(): void
    {
        // Both source tables remain available and copied history is retained across downgrades.
    }

    private function copy(string $source, Closure $map): void
    {
        DB::table($source)->chunkById(250, function ($rows) use ($map): void {
            DB::table('audit_log')->upsert($rows->map($map)->all(), ['legacy_source', 'legacy_id'], ['legacy_id']);
        });
    }

    private function entry(string $source, object $row, string $event, string $description, string $field, int|bool|null $before, int|bool $after, array $properties, int|string|null $subject = null): array
    {
        return [
            'legacy_source' => $source,
            'legacy_id' => $row->id,
            'log_name' => 'portal_audit',
            'event' => $event,
            'description' => $description,
            'causer_type' => self::USER_TYPE,
            'causer_id' => $row->actor_id,
            'subject_type' => $subject === null ? null : self::USER_TYPE,
            'subject_id' => $subject,
            'attribute_changes' => json_encode(['old' => [$field => $before], 'attributes' => [$field => $after]], JSON_THROW_ON_ERROR),
            'properties' => json_encode(['role_id' => $row->role_id] + $properties, JSON_THROW_ON_ERROR),
            'created_at' => $row->created_at,
            'updated_at' => $row->created_at,
        ];
    }

    private function flag(mixed $value): bool
    {
        if (! in_array($value, [true, false, 0, 1, '0', '1'], true)) {
            throw new LogicException('Invalid legacy role audit boolean.');
        }

        return (bool) $value;
    }
};
