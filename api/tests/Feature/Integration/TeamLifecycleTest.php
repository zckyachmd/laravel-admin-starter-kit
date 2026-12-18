<?php

namespace Tests\Feature\Integration;

use App\Models\Team;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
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

    public function test_team_archival_keeps_membership_history_but_excludes_the_team_from_active_queries(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();

        $user = User::factory()->create();
        $active = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']);
        $archive = DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
        $user->teams()->attach([$active, $archive]);

        $this->assertEqualsCanonicalizing([$active, $archive], Team::query()->active()->get()->modelKeys());

        $team = Team::query()->findOrFail($archive);
        $team->archived_at = now('UTC');
        $this->assertTrue($team->save());
        $this->assertNotNull($team->refresh()->archived_at);
        $this->assertSame([$active], $user->teams()->active()->get()->modelKeys());
        $this->assertSame([$user->id], $team->members()->get()->modelKeys());
    }

    public function test_membership_is_unique_and_cascades_from_either_parent(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();

        $user = User::factory()->create();
        $other = User::factory()->create();
        $deletedTeam = Team::query()->forceCreate(['slug' => 'design', 'name' => 'Design']);
        $retainedTeam = Team::query()->forceCreate(['slug' => 'support', 'name' => 'Support']);
        $user->teams()->attach([$deletedTeam->id, $retainedTeam->id]);
        $other->teams()->attach($retainedTeam);
        $membership = ['team_id' => $retainedTeam->id, 'user_id' => $user->id];
        $this->assertSame(0, DB::table('team_memberships')->insertOrIgnore($membership));

        $deletedTeam->delete();
        $this->assertDatabaseMissing('team_memberships', ['team_id' => $deletedTeam->id]);
        $this->assertDatabaseHas('team_memberships', $membership);

        $user->delete();
        $this->assertDatabaseMissing('team_memberships', ['user_id' => $user->id]);
        $this->assertSame([$other->id], $retainedTeam->members()->get()->modelKeys());
    }
}
