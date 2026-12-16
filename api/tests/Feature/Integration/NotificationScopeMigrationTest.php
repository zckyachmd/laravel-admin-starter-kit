<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class NotificationScopeMigrationTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_upgrade_keeps_prior_rows_instance_scoped_and_rollback_will_not_declassify_team_rows(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $migration = require database_path('migrations/2026_12_16_000057_scope_notification_delivery_to_teams.php');
        $migration->down();

        $actor = User::factory()->create();
        $team = DB::table('teams')->insertGetId(['slug' => 'fixture', 'name' => 'Fixture Team']);
        $row = [
            'id' => '00000000-0000-4000-8000-000000000001',
            'type' => 'portal_access_request_submitted',
            'notifiable_type' => $actor->getMorphClass(),
            'notifiable_id' => $actor->id,
            'data' => '[]',
        ];
        DB::table('notifications')->insert($row);
        $migration->up();
        $this->assertDatabaseHas('notifications', $row + ['team_id' => null]);
        $this->assertTrue(Schema::hasIndex('notifications', 'notifications_team_unread'));

        DB::table('notifications')->where('id', $row['id'])->update(['team_id' => $team]);
        $this->expectException(RuntimeException::class);
        $migration->down();
    }
}
