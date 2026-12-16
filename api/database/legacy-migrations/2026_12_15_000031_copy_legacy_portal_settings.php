<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    private const GROUPS = [
        'member_invitations' => 'onboarding',
        'role_definitions' => 'access',
        'role_assignments' => 'access',
    ];

    public function up(): void
    {
        foreach (DB::table('portal_settings')->orderBy('key')->cursor() as $row) {
            $group = self::GROUPS[$row->key] ?? 'legacy-portal';
            DB::table('settings')->insertOrIgnore([
                'group' => $group,
                'name' => $row->key,
                'payload' => json_encode((bool) $row->value, JSON_THROW_ON_ERROR),
                'locked' => false,
            ]);
        }
    }

    public function down(): void
    {
        foreach (self::GROUPS as $name => $group) {
            $payload = DB::table('settings')->where('group', $group)->where('name', $name)->value('payload');
            if (is_string($payload)) {
                DB::table('portal_settings')->upsert([
                    ['key' => $name, 'value' => json_decode($payload, flags: JSON_THROW_ON_ERROR)],
                ], ['key'], ['value']);
            }
        }
    }
};
