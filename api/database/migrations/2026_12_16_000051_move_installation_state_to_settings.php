<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('first_admin_claims')) {
            return; // A previous run completed the DDL before the migration was recorded.
        }

        DB::transaction(static function (): void {
            $claims = DB::table('first_admin_claims')->lockForUpdate()->get();
            $key = ['group' => '_installation', 'name' => 'access'];
            $existing = DB::table('settings')->where($key)->lockForUpdate()->first();
            if ($claims->isEmpty() && $existing === null) {
                return;
            }

            $claim = $claims->count() === 1 ? $claims->first() : null;
            $teams = match ($claim?->permission_teams) {
                true, 1, '1' => true,
                false, 0, '0' => false,
                default => null,
            };
            if ($claim === null || (int) $claim->id !== 1 || $teams === null || $teams !== config('permission.teams')) {
                throw new RuntimeException('Cannot move installation state: the recorded Teams mode is missing or does not match configuration.');
            }
            $payload = [
                'permission_teams' => $teams,
                'permission_catalog_ready_at' => $claim->permission_catalog_ready_at,
            ];

            if ($existing === null) {
                DB::table('settings')->insert($key + [
                    'locked' => true,
                    'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
                    'created_at' => now('UTC'),
                    'updated_at' => now('UTC'),
                ]);
                $existing = DB::table('settings')->where($key)->lockForUpdate()->sole();
            }

            $stored = json_decode($existing->payload, true, flags: JSON_THROW_ON_ERROR);
            if (! in_array($existing->locked, [true, 1, '1'], true) || ! is_array($stored)
                || count($stored) !== count($payload) || ($stored['permission_teams'] ?? null) !== $teams
                || ! array_key_exists('permission_catalog_ready_at', $stored)
                || $stored['permission_catalog_ready_at'] !== $payload['permission_catalog_ready_at']) {
                throw new RuntimeException('Cannot move installation state: existing state differs from the original claim.');
            }
        });

        Schema::drop('first_admin_claims');
    }

    public function down(): void
    {
        throw new RuntimeException('Installation-state cutover is forward-only; restore the pre-cutover backup to revert.');
    }
};
