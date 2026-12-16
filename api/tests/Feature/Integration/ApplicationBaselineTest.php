<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Installation\InstallationState;
use App\Platform\Installation\InstallerTerminal;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class ApplicationBaselineTest extends TestCase
{
    use FreshPermissionSchema;

    private const string MIGRATION = '2026_12_16_000073_create_application_baseline';

    public function test_partial_schema_cannot_be_silently_adopted_or_changed(): void
    {
        $this->migratePermissionSchema('database/migrations/'.self::MIGRATION.'.php');
        $baseline = require database_path('migrations/'.self::MIGRATION.'.php');
        DB::table('migrations')->delete();
        Schema::create('synthetic_unmanaged', fn (Blueprint $table) => $table->id());

        try {
            $baseline->up();
            $this->fail('An unproven schema cannot be adopted.');
        } catch (LogicException $error) {
            $this->assertStringContainsString('Cannot adopt the baseline', $error->getMessage());
        }
        $this->assertTrue(Schema::hasTable('synthetic_unmanaged'));
        $this->assertDatabaseEmpty('migrations');
    }

    #[DataProvider('modes')]
    public function test_fresh_installer_uses_baseline_and_reruns_without_recreating_data(bool $teams): void
    {
        config(['permission.teams' => $teams, 'installation.admin_name' => 'Synthetic Owner',
            'installation.admin_email' => 'owner@example.test', 'installation.default_team_name' => 'Synthetic Team']);
        $this->migratePermissionSchema();
        // The helper first proves this is a disposable QA database.
        $this->artisan('db:wipe')->assertSuccessful();
        $this->mock(InstallerTerminal::class)->shouldReceive('readPasswordFromStdin')->once()
            ->andReturn('Synthetic installer password never printed 42!');
        $options = ['--no-interaction' => true, '--password-stdin' => true];
        $this->artisan('app:install', $options)->assertSuccessful();
        $this->assertDatabaseHas('migrations', ['migration' => self::MIGRATION]);
        $this->assertDatabaseMissing('migrations', ['migration' => '2026_12_16_000072_add_notification_foreground_receipts']);
        $this->assertSame($teams, InstallationState::read()?->permission_teams);
        $this->assertSame($teams, Schema::hasTable('teams'));
        $owner = User::query()->sole();
        config(['installation.admin_email' => 'another@example.test']);
        $this->artisan('app:install', $options)->assertSuccessful();
        $this->assertSame($owner->id, User::query()->sole()->id);
    }

    #[DataProvider('modes')]
    public function test_baseline_structure_matches_frozen_fresh_legacy_schema(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        // Later migrations, such as chat tables, are not part of this baseline comparison.
        $this->migratePermissionSchema('database/migrations/'.self::MIGRATION.'.php');
        $baseline = $this->schema();
        $this->artisan('migrate:fresh', ['--path' => 'database/legacy-migrations'])->assertSuccessful();
        $this->assertSame($baseline, $this->schema());
    }

    /** @return array<string, mixed> */
    private function schema(): array
    {
        $result = [];
        foreach (array_column(Schema::getTables(), 'name') as $name) {
            if ($name === 'migrations') {
                continue;
            }
            $indexes = collect(Schema::getIndexes($name))->map(static fn (array $index): array => [
                $index['columns'], $index['type'], $index['unique'], $index['primary'],
            ])->sortBy(static fn (array $index): string => json_encode($index, JSON_THROW_ON_ERROR))->values()->all();
            $foreign = collect(Schema::getForeignKeys($name))->map(static fn (array $key): array => [
                $key['columns'], $key['foreign_table'], $key['foreign_columns'], $key['on_update'], $key['on_delete'],
            ])->sortBy(static fn (array $key): string => json_encode($key, JSON_THROW_ON_ERROR))->values()->all();
            $result[$name] = [Schema::getColumns($name), $indexes, $foreign];
        }
        ksort($result);

        return $result;
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'instance only' => [false]];
    }
}
