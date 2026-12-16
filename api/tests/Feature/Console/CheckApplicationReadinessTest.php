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

    public function test_security_readiness_checks_the_effective_limiter_without_writing_counters(): void
    {
        config(['queue.default' => 'database', 'cache.default' => 'array', 'cache.limiter' => 'database']);
        $this->createPortalAdmin();
        $this->artisan('app:ready --security')
            ->expectsOutput('Shared rate-limit store configuration checked. Verify the actual ingress and counter sharing privately before routing traffic.')
            ->assertSuccessful();
        $this->assertDatabaseCount('jobs', 0);
        $this->assertDatabaseCount('cache', 0);

        config(['cache.limiter' => null]);
        $this->artisan('app:ready --security')
            ->expectsOutput('Shared rate-limit storage is not configured or its database table is not ready.')
            ->assertFailed();
        $this->artisan('app:ready')->assertSuccessful();

        config(['cache.limiter' => 'database', 'cache.stores.database.table' => 'missing_fixture_cache']);
        $this->artisan('app:ready --security')->assertFailed();

        config(['cache.limiter' => 'redis', 'cache.stores.redis.connection' => 'missing_fixture_redis']);
        $this->artisan('app:ready --security')->assertFailed();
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
