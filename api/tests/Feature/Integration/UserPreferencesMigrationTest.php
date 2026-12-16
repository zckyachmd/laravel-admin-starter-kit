<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class UserPreferencesMigrationTest extends TestCase
{
    use FreshPermissionSchema;

    public function test_table_rename_preserves_existing_preferences_and_user_cascade(): void
    {
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000052_rename_account_preferences_to_user_preferences.php');
        $migration->down();
        $migration->down();
        $this->assertFalse(Schema::hasTable('user_preferences'));

        $indonesian = User::factory()->create();
        $english = User::factory()->create();
        $existing = [
            ['user_id' => $indonesian->id, 'locale' => 'id', 'theme' => 'dark', 'web_push_enabled' => false],
            ['user_id' => $english->id, 'locale' => 'en', 'theme' => 'system', 'web_push_enabled' => true],
        ];
        DB::table('account_preferences')->insert($existing);

        $migration->up();
        $migration->up();
        $this->assertFalse(Schema::hasTable('account_preferences'));
        foreach ($existing as $row) {
            $this->assertDatabaseHas('user_preferences', $row);
        }
        $this->assertDatabaseCount('user_preferences', 2);
        $this->assertTrue(Schema::hasIndex('user_preferences', ['user_id'], 'primary'));

        $migration->down();
        $this->assertFalse(Schema::hasTable('user_preferences'));
        foreach ($existing as $row) {
            $this->assertDatabaseHas('account_preferences', $row);
        }
        $migration->up();
        $indonesian->delete();
        $this->assertDatabaseMissing('user_preferences', ['user_id' => $indonesian->id]);
        $this->assertDatabaseHas('user_preferences', $existing[1]);
    }

    public function test_timezone_migration_preserves_old_preferences_and_can_resume(): void
    {
        $this->migratePermissionSchema();
        $migration = require database_path('legacy-migrations/2026_12_16_000068_add_timezone_to_user_preferences.php');
        $migration->down();

        $existing = ['user_id' => User::factory()->create()->id, 'locale' => 'id', 'theme' => 'dark', 'web_push_enabled' => false];
        DB::table('user_preferences')->insert($existing);
        $migration->up();
        $this->assertDatabaseHas('user_preferences', $existing + ['timezone' => null]);

        DB::table('user_preferences')->where('user_id', $existing['user_id'])->update(['timezone' => 'Asia/Jakarta']);
        $migration->up();
        $this->assertDatabaseHas('user_preferences', $existing + ['timezone' => 'Asia/Jakarta']);

        $migration->down();
        $this->assertFalse(Schema::hasColumn('user_preferences', 'timezone'));
        $this->assertDatabaseHas('user_preferences', $existing);
    }
}
