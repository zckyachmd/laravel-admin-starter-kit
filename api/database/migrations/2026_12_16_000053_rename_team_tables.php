<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->rename('portal_teams', 'teams', 'portal_team_memberships', 'team_memberships', 'portal_team_id', 'team_id');
    }

    public function down(): void
    {
        $this->rename('teams', 'portal_teams', 'team_memberships', 'portal_team_memberships', 'team_id', 'portal_team_id');
    }

    private function rename(string $teams, string $nextTeams, string $memberships, string $nextMemberships, string $key, string $nextKey): void
    {
        $enabled = $this->teamsEnabled();
        $oldTeams = Schema::hasTable($teams);
        $newTeams = Schema::hasTable($nextTeams);
        $oldMemberships = Schema::hasTable($memberships);
        $newMemberships = Schema::hasTable($nextMemberships);

        if (! $enabled) {
            if ($oldTeams || $newTeams || $oldMemberships || $newMemberships) {
                throw new RuntimeException('Teams is disabled but team tables exist.');
            }

            return;
        }

        if ($oldTeams === $newTeams || $oldMemberships === $newMemberships || ($oldTeams && $newMemberships)) {
            throw new RuntimeException('Team tables are missing, ambiguous, or in an unsupported rename state.');
        }

        $currentTeams = $oldTeams ? $teams : $nextTeams;
        $currentMemberships = $oldMemberships ? $memberships : $nextMemberships;
        $oldKey = Schema::hasColumn($currentMemberships, $key);
        $newKey = Schema::hasColumn($currentMemberships, $nextKey);
        if ($oldKey === $newKey || ($oldMemberships && $newKey)
            || ! Schema::hasColumns($currentTeams, ['id', 'slug', 'name', 'archived_at'])
            || ! Schema::hasColumn($currentMemberships, 'user_id')) {
            throw new RuntimeException('Team membership key or required team columns do not match the rename state.');
        }

        if ($oldTeams) {
            Schema::rename($teams, $nextTeams);
        }
        if ($oldMemberships) {
            Schema::rename($memberships, $nextMemberships);
        }
        if ($oldKey) {
            Schema::table($nextMemberships, static function (Blueprint $table) use ($key, $nextKey): void {
                $table->renameColumn($key, $nextKey);
            });
        }
    }

    private function teamsEnabled(): bool
    {
        $configured = config('permission.teams');
        $state = DB::table('settings')->where(['group' => '_installation', 'name' => 'access'])->first(['locked', 'payload']);
        if ($state !== null) {
            $payload = json_decode($state->payload, true);
            if (! in_array($state->locked, [true, 1, '1'], true)
                || ! is_array($payload)
                || ! is_bool($payload['permission_teams'] ?? null)
                || $payload['permission_teams'] !== $configured) {
                throw new RuntimeException('Recorded Teams mode does not match configuration.');
            }
        }

        $tables = config('permission.table_names');
        $pivotKey = config('permission.column_names.team_foreign_key');
        if (! is_bool($configured) || ! is_string($pivotKey) || $pivotKey === ''
            || ! Schema::hasTable($tables['model_has_roles']) || ! Schema::hasTable($tables['model_has_permissions'])
            || Schema::hasColumn($tables['model_has_roles'], $pivotKey) !== $configured
            || Schema::hasColumn($tables['model_has_permissions'], $pivotKey) !== $configured) {
            throw new RuntimeException('Teams mode does not match the Spatie pivot schema.');
        }

        return $configured;
    }
};
