<?php

namespace Tests\Feature\Integration;

use App\Models\Team;
use App\Models\User;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Schema\Blueprint;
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

        $migration = require database_path('legacy-migrations/2026_12_16_000050_add_portal_team_archival.php');
        $rename = require database_path('legacy-migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        $migration->down();
        $existing = DB::table('portal_teams')->insertGetId(['slug' => 'default', 'name' => 'Default team']);
        $user = User::factory()->create();
        $anotherUser = User::factory()->create();
        DB::table('portal_team_memberships')->insert([
            ['portal_team_id' => $existing, 'user_id' => $user->id],
            ['portal_team_id' => $existing, 'user_id' => $anotherUser->id],
        ]);
        $role = DB::table('roles')->insertGetId(['team_id' => $existing, 'name' => 'reviewer', 'guard_name' => 'web']);
        $assignment = [
            'team_id' => $existing, 'role_id' => $role, 'model_id' => $user->id, 'model_type' => $user->getMorphClass(),
        ];
        DB::table('model_has_roles')->insert($assignment);
        InstallationState::create(true);

        $migration->up();
        $rename->up();
        $this->assertFalse(Schema::hasTable('portal_teams'));
        $this->assertFalse(Schema::hasTable('portal_team_memberships'));

        $this->assertSame([$existing], $user->teams()->active()->get()->modelKeys());
        $this->assertDatabaseHas('teams', ['id' => $existing, 'archived_at' => null]);

        $this->assertDatabaseHas('model_has_roles', $assignment);
        $this->assertSame(0, DB::table('team_memberships')->insertOrIgnore(['team_id' => $existing, 'user_id' => $user->id]));

        $anotherUser->delete();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $existing, 'user_id' => $anotherUser->id]);
        DB::table('teams')->where('id', $existing)->delete();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $existing, 'user_id' => $user->id]);
    }

    public function test_rename_resumes_after_each_completed_ddl_step(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $rename = require database_path('legacy-migrations/2026_12_16_000053_rename_team_tables.php');
        $team = DB::table('teams')->insertGetId(['slug' => 'retry', 'name' => 'Retry']);
        $user = User::factory()->create();
        $user->teams()->attach($team);
        InstallationState::create(true);

        for ($step = 1; $step <= 3; $step++) {
            $rename->down();
            Schema::rename('portal_teams', 'teams');
            if ($step >= 2) {
                Schema::rename('portal_team_memberships', 'team_memberships');
            }
            if ($step >= 3) {
                Schema::table('team_memberships', static function (Blueprint $table): void {
                    $table->renameColumn('portal_team_id', 'team_id');
                });
            }

            $rename->up();

            $this->assertDatabaseHas('team_memberships', ['team_id' => $team, 'user_id' => $user->id]);
            $this->assertFalse(Schema::hasTable('portal_teams'));
            $this->assertFalse(Schema::hasTable('portal_team_memberships'));
        }
    }

    public function test_rename_rejects_missing_team_memberships_without_changing_the_remaining_table(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $rename = require database_path('legacy-migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        Schema::drop('portal_team_memberships');

        try {
            $rename->up();
            $this->fail('An incomplete Teams schema was accepted.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Team tables are missing', $exception->getMessage());
        }

        $this->assertTrue(Schema::hasTable('portal_teams'));
        $this->assertFalse(Schema::hasTable('teams'));
    }

    public function test_rename_refuses_a_mode_mismatch_before_ddl(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $rename = require database_path('legacy-migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        InstallationState::create(true);
        config(['permission.teams' => false]);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Recorded Teams mode does not match configuration.');
        $rename->up();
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

        $migration = require database_path('legacy-migrations/2026_12_16_000050_add_portal_team_archival.php');
        $rename = require database_path('legacy-migrations/2026_12_16_000053_rename_team_tables.php');
        $rename->down();
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Removing team archival would reactivate archived teams.');
        $migration->down();
    }
}
