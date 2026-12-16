<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class UserAccessRequestsTableMigrationTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('teamModes')]
    public function test_forward_rename_and_rollback_retain_data_and_pending_constraints(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000062_rename_user_access_requests.php');
        $this->assertFalse(Schema::hasTable('portal_access_requests'));
        $migration->down();

        $actor = User::factory()->create();
        $request = ['user_id' => $actor->id, 'pending_user_id' => $actor->id,
            'reason' => 'Synthetic request', 'requested_at' => '2026-12-16 02:00:00'];
        $id = DB::table('portal_access_requests')->insertGetId($request);
        if ($teams) {
            $team = DB::table('teams')->insertGetId(['slug' => 'second', 'name' => 'Second']);
            DB::table('portal_access_requests')->insert($request + ['team_id' => $team, 'scope_key' => $team]);
        }

        $migration->up();
        $migration->up(); // The DDL may have completed before the ledger write.
        $this->assertFalse(Schema::hasTable('portal_access_requests'));
        $this->assertDatabaseHas('user_access_requests', $request + ['id' => $id, 'scope_key' => 0]);
        try {
            DB::table('user_access_requests')->insert($request);
            $this->fail('Duplicate instance pending request was accepted.');
        } catch (UniqueConstraintViolationException) {
            $this->assertDatabaseCount('user_access_requests', $teams ? 2 : 1);
        }

        $migration->down();
        $migration->down();
        $this->assertFalse(Schema::hasTable('user_access_requests'));
        $this->assertDatabaseCount('portal_access_requests', $teams ? 2 : 1);
        $migration->up();
        $actor->delete();
        $this->assertDatabaseEmpty('user_access_requests');
    }

    public function test_resume_refuses_a_destination_missing_the_pending_constraint(): void
    {
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000062_rename_user_access_requests.php');
        Schema::table('user_access_requests', function (Blueprint $table): void {
            $table->dropUnique('access_requests_scope_pending_unique');
        });

        try {
            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('unexpected request schema');
            $migration->up();
        } finally {
            Schema::table('user_access_requests', function (Blueprint $table): void {
                $table->unique(['scope_key', 'pending_user_id'], 'access_requests_scope_pending_unique');
            });
        }
    }

    public function test_rename_refuses_when_both_source_and_destination_exist(): void
    {
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000062_rename_user_access_requests.php');
        Schema::create('portal_access_requests', function (Blueprint $table): void {
            $table->id();
        });

        try {
            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('source and destination are ambiguous');
            $migration->up();
        } finally {
            Schema::drop('portal_access_requests');
        }
    }

    /** @return array<string, array{bool}> */
    public static function teamModes(): array
    {
        return ['instance only' => [false], 'teams enabled' => [true]];
    }
}
