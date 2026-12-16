<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use DomainException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class NotificationScopeMigrationTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_incomplete_delivery_ledger_does_not_discard_legacy_alert_data(): void
    {
        $this->migratePermissionSchema();
        $receipt = require database_path('legacy-migrations/2026_12_16_000072_add_notification_foreground_receipts.php');
        $ledger = require database_path('legacy-migrations/2026_12_16_000071_create_notification_alert_deliveries.php');
        $receipt->down();
        $ledger->down();
        Schema::create('notification_alert_deliveries', function (Blueprint $table): void {
            $table->uuid('notification_id');
            $table->char('recipient_key', 64);
            $table->string('channel', 16);
            $table->primary(['notification_id', 'recipient_key']);
        });

        try {
            $ledger->up();
            $this->fail('A MySQL cutover interrupted before the foreign key must stop safely.');
        } catch (DomainException) {
            $this->assertTrue(Schema::hasColumn('notifications', 'alert_channel'));
        }
    }

    public function test_upgrade_keeps_prior_rows_instance_scoped_and_rollback_will_not_declassify_team_rows(): void
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000057_scope_notification_delivery_to_teams.php');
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
