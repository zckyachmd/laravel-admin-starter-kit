<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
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
        // Teams-disabled installations have no team storage. Check actual schema, not mutable configuration.
        if (Schema::hasTable($teams)) {
            Schema::rename($teams, $nextTeams);
        }
        if (Schema::hasTable($memberships)) {
            Schema::rename($memberships, $nextMemberships);
        }
        if (Schema::hasColumn($nextMemberships, $key)) {
            Schema::table($nextMemberships, static function (Blueprint $table) use ($key, $nextKey): void {
                $table->renameColumn($key, $nextKey);
            });
        }
    }
};
