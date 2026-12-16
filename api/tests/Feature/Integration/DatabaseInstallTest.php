<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Installation\InstallationState;
use App\Platform\Installation\InstallerTerminal;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class DatabaseInstallTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_fresh_installer_uses_native_migrations_and_reruns_without_recreating_data(bool $teams): void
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
        $files = array_map(static fn (string $path): string => basename($path, '.php'), glob(database_path('migrations/*.php')) ?: []);
        $this->assertSame($files, DB::table('migrations')->orderBy('migration')->pluck('migration')->all());
        $this->assertSame($teams, InstallationState::read()?->permission_teams);
        $this->assertSame($teams, Schema::hasTable('teams'));
        $this->assertSame($teams, Schema::hasColumn('model_has_roles', 'team_id'));
        $this->assertTrue(Schema::hasIndex('user_access_requests', ['scope_key', 'pending_user_id'], 'unique'));
        $this->assertTrue(Schema::hasIndex('notification_alert_deliveries', ['notification_id', 'recipient_key'], 'primary'));
        $this->assertTrue(collect(Schema::getForeignKeys('notification_alert_deliveries'))->contains(
            static fn (array $key): bool => $key['columns'] === ['notification_id']
                && $key['foreign_table'] === 'notifications' && strtolower($key['on_delete']) === 'cascade',
        ));
        $this->assertDatabaseMissing('roles', ['name' => 'member']);
        $this->assertDatabaseMissing('permissions', ['name' => 'users.import']);
        $this->assertFalse(Schema::hasTable('account_profile_audits'));
        $this->assertFalse(Schema::hasColumn('audit_log', 'legacy_source'));
        $this->assertFalse(Schema::hasColumn('audit_log', 'legacy_id'));
        $owner = User::query()->sole();
        config(['installation.admin_email' => 'another@example.test']);
        $this->artisan('app:install', $options)->assertSuccessful();
        $this->assertSame($owner->id, User::query()->sole()->id);
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'instance only' => [false]];
    }
}
