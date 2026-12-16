<?php

namespace Tests\Feature\Integration;

use App\Models\Team;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamLifecycleTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_teams_disabled_install_has_no_team_tables(): void
    {
        config(['permission.teams' => false]);
        $this->migratePermissionSchema();
        $this->assertFalse(Schema::hasTable('teams'));
        $this->assertFalse(Schema::hasTable('team_memberships'));
    }

    public function test_lifecycle_migration_keeps_existing_teams_active(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();

        $migration = require database_path('migrations/2026_12_16_000050_add_portal_team_archival.php');
        $rename = require database_path('migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        $migration->down();
        $existing = DB::table('portal_teams')->insertGetId(['slug' => 'default', 'name' => 'Default team']);
        $user = User::factory()->create();
        DB::table('portal_team_memberships')->insert(['portal_team_id' => $existing, 'user_id' => $user->id]);

        $migration->up();
        $rename->up();
        $this->assertFalse(Schema::hasTable('portal_teams'));
        $this->assertFalse(Schema::hasTable('portal_team_memberships'));

        $this->assertSame([$existing], $user->teams()->active()->get()->modelKeys());
        $this->assertDatabaseHas('teams', ['id' => $existing, 'archived_at' => null]);

        DB::table('teams')->where('id', $existing)->delete();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $existing, 'user_id' => $user->id]);
    }

    public function test_team_archival_keeps_membership_history_but_excludes_the_team_from_active_queries(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();

        $user = User::factory()->create();
        $active = DB::table('teams')->insertGetId(['slug' => 'design', 'name' => 'Design']);
        $archive = DB::table('teams')->insertGetId(['slug' => 'support', 'name' => 'Support']);
        $user->teams()->attach([$active, $archive]);

        $this->assertEqualsCanonicalizing([$active, $archive], Team::query()->active()->get()->modelKeys());

        $team = Team::query()->findOrFail($archive);
        $team->archived_at = now('UTC');
        $this->assertTrue($team->save());
        $this->assertNotNull($team->refresh()->archived_at);
        $this->assertSame([$active], $user->teams()->active()->get()->modelKeys());
        $this->assertSame([$user->id], $team->members()->get()->modelKeys());

        $migration = require database_path('migrations/2026_12_16_000050_add_portal_team_archival.php');
        $rename = require database_path('migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Removing team archival would reactivate archived teams.');
        $migration->down();
    }
}
