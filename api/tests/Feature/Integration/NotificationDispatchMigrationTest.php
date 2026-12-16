<?php

namespace Tests\Feature\Integration;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class NotificationDispatchMigrationTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_dispatch_rename_preserves_checkpoints_and_primary_key(): void
    {
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000054_rename_portal_notification_dispatches.php');
        $migration->down();
        $migration->down();

        $checkpoints = [
            ['id' => '10000000-0000-4000-8000-000000000001', 'cursor' => 31, 'max_user_id' => 42, 'created_at' => '2026-12-15 12:00:00'],
            ['id' => '10000000-0000-4000-8000-000000000002', 'cursor' => 0, 'max_user_id' => null, 'created_at' => '2026-12-15 12:01:00'],
        ];
        DB::table('portal_notification_dispatches')->insert($checkpoints);

        $migration->up();
        $migration->up();
        $this->assertFalse(Schema::hasTable('portal_notification_dispatches'));
        $this->assertTrue(Schema::hasIndex('notification_dispatches', ['id'], 'primary'));
        foreach ($checkpoints as $checkpoint) {
            $this->assertDatabaseHas('notification_dispatches', $checkpoint);
        }
        $this->assertDatabaseCount('notification_dispatches', 2);

        $migration->down();
        $this->assertFalse(Schema::hasTable('notification_dispatches'));
        foreach ($checkpoints as $checkpoint) {
            $this->assertDatabaseHas('portal_notification_dispatches', $checkpoint);
        }
        $migration->up();
    }

    public function test_dispatch_rename_refuses_ambiguous_schema(): void
    {
        $this->migratePermissionSchema();
        $createLegacy = require database_path('legacy-migrations/2026_12_15_000038_create_portal_notification_dispatches_table.php');
        $createLegacy->up();

        try {
            $rename = require database_path('legacy-migrations/2026_12_16_000054_rename_portal_notification_dispatches.php');
            $this->expectException(LogicException::class);
            $rename->up();
        } finally {
            $createLegacy->down();
        }
    }
}
