<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    // Freeze historical keys and morph type so future application changes cannot reinterpret this data.
    private const string USER_TYPE = 'App\\Models\\User';

    private const array SETTINGS = ['member_invitations', 'role_definitions', 'role_assignments'];

    public function up(): void
    {
        DB::transaction(function (): void {
            DB::table('activity_log')->where('log_name', 'portal_audit')->chunkById(250, function ($rows): void {
                $imports = [];
                foreach ($rows as $row) {
                    $changes = is_string($row->attribute_changes) ? json_decode($row->attribute_changes, true) : null;
                    $before = $changes['old']['web_push_enabled'] ?? null;
                    $after = $changes['attributes']['web_push_enabled'] ?? null;
                    $properties = is_string($row->properties) ? json_decode($row->properties, true) : null;
                    $requestId = $properties['request_id'] ?? null;

                    if ($row->event !== 'web_push_preference_changed'
                        || $row->causer_type !== self::USER_TYPE || $row->subject_type !== self::USER_TYPE
                        || ! $this->validId($row->causer_id) || ! $this->validId($row->subject_id)
                        || (string) $row->causer_id !== (string) $row->subject_id
                        || ! is_bool($before) || ! is_bool($after) || $before === $after
                        || ! $this->validTimestamp($row->created_at) || ! $this->validTimestamp($row->updated_at)
                        || ($row->properties !== null && ! is_array($properties))
                        || ($requestId !== null && (! is_string($requestId) || preg_match('/\A[a-f0-9]{32}\z/', $requestId) !== 1))) {
                        throw new LogicException("Invalid activity_log audit row {$row->id}.");
                    }

                    $imports[] = array_replace(
                        $this->entry('activity_log', $row, 'web_push_preference_changed', 'Web push preference changed', 'web_push_enabled', $before, $after),
                        [
                            'causer_id' => $row->causer_id,
                            'subject_type' => self::USER_TYPE,
                            'subject_id' => $row->subject_id,
                            'properties' => $requestId === null ? null : json_encode(['request_id' => $requestId], JSON_THROW_ON_ERROR),
                            'updated_at' => $row->updated_at,
                        ],
                    );
                }
                DB::table('audit_log')->upsert($imports, ['legacy_source', 'legacy_id'], ['legacy_id']);
            });

            DB::table('portal_settings_audits')->chunkById(250, function ($rows): void {
                $imports = [];
                foreach ($rows as $row) {
                    if (! in_array($row->setting, self::SETTINGS, true)
                        || ! in_array($row->previous, [0, 1, '0', '1', false, true], true)
                        || ! in_array($row->current, [0, 1, '0', '1', false, true], true)
                        || (bool) $row->previous === (bool) $row->current
                        || ! $this->validId($row->actor_id) || ! $this->validTimestamp($row->created_at)) {
                        throw new LogicException("Invalid portal_settings_audits row {$row->id}.");
                    }

                    $imports[] = $this->entry(
                        'portal_settings_audits', $row, 'portal_setting_changed', 'Portal setting changed',
                        $row->setting, (bool) $row->previous, (bool) $row->current,
                    );
                }
                DB::table('audit_log')->upsert($imports, ['legacy_source', 'legacy_id'], ['legacy_id']);
            });
        });
    }

    public function down(): void
    {
        // Preserve the unified history, including rows created after cutover. A later up() is idempotent.
    }

    /** @return array<string, mixed> */
    private function entry(string $source, object $row, string $event, string $description, string $field, bool $before, bool $after): array
    {
        return [
            'legacy_source' => $source,
            'legacy_id' => $row->id,
            'log_name' => 'portal_audit',
            'event' => $event,
            'description' => $description,
            'causer_type' => self::USER_TYPE,
            'causer_id' => $row->actor_id ?? null,
            'subject_type' => null,
            'subject_id' => null,
            'attribute_changes' => json_encode(['old' => [$field => $before], 'attributes' => [$field => $after]], JSON_THROW_ON_ERROR),
            'properties' => null,
            'created_at' => $row->created_at,
            'updated_at' => $row->created_at,
        ];
    }

    private function validId(mixed $value): bool
    {
        return (is_int($value) || is_string($value)) && preg_match('/\A[1-9][0-9]{0,19}\z/', (string) $value) === 1;
    }

    private function validTimestamp(mixed $value): bool
    {
        if (! is_string($value) || preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\z/', $value) !== 1) {
            return false;
        }

        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value, new DateTimeZone('UTC'));

        return $parsed !== false && $parsed->format('Y-m-d H:i:s') === $value;
    }
};
