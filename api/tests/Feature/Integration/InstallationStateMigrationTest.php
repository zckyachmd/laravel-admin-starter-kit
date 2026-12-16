<?php

namespace Tests\Feature\Integration;

use App\Platform\Installation\InstallationState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class InstallationStateMigrationTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_existing_state_is_copied_and_retry_is_safe(bool $teams, ?string $ready): void
    {
        $this->beforeCutover($teams);
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => $teams, 'permission_catalog_ready_at' => $ready]);
        $migration = require database_path('legacy-migrations/2026_12_16_000051_move_installation_state_to_settings.php');
        $migration->up();
        $migration->up();

        $this->assertFalse(Schema::hasTable('first_admin_claims'));
        $this->assertSame($teams, InstallationState::read()?->permission_teams);
        $this->assertSame($ready, InstallationState::read()?->permission_catalog_ready_at);
        $this->assertSame(1, InstallationState::query()->count());
    }

    public function test_cutover_rejects_unknown_old_mode_and_preserves_the_original_row(): void
    {
        $this->beforeCutover(true);
        DB::table('first_admin_claims')->insert(['id' => 1]);
        $migration = require database_path('legacy-migrations/2026_12_16_000051_move_installation_state_to_settings.php');
        try {
            $migration->up();
            $this->fail('Cutover must not adopt the boot configuration.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('recorded Teams mode is missing', $error->getMessage());
        }

        $this->assertDatabaseHas('first_admin_claims', ['id' => 1, 'permission_teams' => null]);
        $this->assertSame(0, InstallationState::query()->count());
    }

    public function test_cutover_checks_a_prior_copy_before_dropping_the_original(): void
    {
        $this->beforeCutover(true);
        $ready = '2026-12-16 02:30:00';
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => true, 'permission_catalog_ready_at' => $ready]);
        InstallationState::create(true);
        $migration = require database_path('legacy-migrations/2026_12_16_000051_move_installation_state_to_settings.php');

        try {
            $migration->up();
            $this->fail('Cutover must not drop the table after checking a different state.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('existing state differs', $error->getMessage());
        }
        $this->assertDatabaseHas('first_admin_claims', ['id' => 1, 'permission_catalog_ready_at' => $ready]);

        // Simulates a prior successful copy followed by a crash before DROP TABLE.
        InstallationState::markCatalogReady($ready);
        $migration->up();
        $this->assertFalse(Schema::hasTable('first_admin_claims'));
        $this->assertSame($ready, InstallationState::read()?->permission_catalog_ready_at);
    }

    /** @return array<string,array{bool,?string}> */
    public static function modes(): array
    {
        return ['teams ready' => [true, '2026-12-16 02:30:00'], 'no teams pending' => [false, null]];
    }

    private function beforeCutover(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        Schema::create('first_admin_claims', static function ($table): void {
            $table->unsignedInteger('id')->primary();
            $table->boolean('permission_teams')->nullable();
            $table->timestamp('permission_catalog_ready_at')->nullable();
        });
    }
}
