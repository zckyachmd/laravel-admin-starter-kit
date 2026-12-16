<?php

namespace Tests\Feature\Console;

use App\Platform\Installation\InstallationState;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class CheckApplicationReadinessTest extends TestCase
{
    use RefreshDatabase;

    public function test_readiness_is_read_only_and_checks_catalog_and_queue_presence(): void
    {
        config(['queue.default' => 'database']);
        $this->artisan('app:ready')->expectsOutput('The installed access catalog or team mode is not ready.')->assertFailed();

        $this->createPortalAdmin();
        $this->artisan('app:ready')->assertSuccessful();
        $this->assertDatabaseCount('jobs', 0);

        config(['queue.connections.database.table' => 'missing_queue_fixture']);
        $this->artisan('app:ready')->expectsOutput('Database queue storage is not ready.')->assertFailed();
    }

    public function test_readiness_rejects_incompatible_migration_history_and_team_mode(): void
    {
        config(['queue.default' => 'database']);
        $this->createPortalAdmin();
        $teams = InstallationState::read()?->permission_teams;
        $this->assertIsBool($teams);
        config(['permission.teams' => ! $teams]);
        $this->artisan('app:ready')->expectsOutput('The installed access catalog or team mode is not ready.')->assertFailed();

        config(['permission.teams' => $teams]);
        DB::table('migrations')->insert(['migration' => 'unknown_release_fixture', 'batch' => 1]);
        $this->artisan('app:ready')->expectsOutput('Database migration history does not match this release.')->assertFailed();
    }
}
