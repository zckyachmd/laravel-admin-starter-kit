<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationState;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class OlderInstallUpgradeTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_populated_old_schema_upgrades_in_place(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        $this->artisan('migrate:fresh', ['--realpath' => true, '--path' => $this->paths(63)])->assertSuccessful();
        InstallationState::create($teams);
        $ready = '2026-12-15 05:00:01';
        InstallationState::markCatalogReady($ready);
        $admin = User::factory()->create(['is_admin' => true]);
        $member = User::factory()->create();
        $teamId = $teams ? DB::table('teams')->insertGetId(['slug' => 'default', 'name' => 'Original']) : null;
        $scope = $teamId === null ? [] : ['team_id' => $teamId];
        $role = Role::query()->create($scope + ['name' => 'admin', 'guard_name' => 'web']);
        foreach (PermissionCatalog::configured()['roles']['admin'] as $permission) {
            $role->givePermissionTo(Permission::findOrCreate($permission, 'web'));
        }
        DB::table('model_has_roles')->insert($scope + ['role_id' => $role->id, 'model_type' => $admin->getMorphClass(), 'model_id' => $admin->id]);
        if ($teams) {
            DB::table('team_memberships')->insert(['team_id' => $teamId, 'user_id' => $admin->id]);
        }
        DB::table('settings')->insert(['group' => 'access', 'name' => 'role_definitions', 'payload' => 'false', 'locked' => false]);

        $this->artisan('migrate', ['--realpath' => true, '--path' => $this->paths(70)])->assertSuccessful();
        $this->assertTrue(app(PortalPermissions::class)->isSuperAdmin($admin));
        $this->assertFalse(app(PortalPermissions::class)->isSuperAdmin($member));
        $this->assertSame($teams, InstallationState::read()?->permission_teams);
        $payload = DB::table('settings')->where('group', 'access')->where('name', 'role_definitions')->value('payload');
        $this->assertIsString($payload);
        $this->assertFalse(json_decode($payload, true, flags: JSON_THROW_ON_ERROR));
        if ($teams) {
            $this->assertDatabaseHas('team_memberships', ['team_id' => $teamId, 'user_id' => $admin->id]);
        }

        $id = (string) Str::uuid();
        DB::table('notifications')->insert(['id' => $id, 'type' => 'fixture', 'data' => '{}', 'notifiable_type' => $admin->getMorphClass(),
            'notifiable_id' => $admin->id, 'read_at' => $ready, 'created_at' => $ready, 'alert_channel' => 'push']);
        $this->artisan('migrate', ['--realpath' => true, '--path' => $this->paths(71)])->assertSuccessful();
        $key = str_repeat('a', 64);
        DB::table('notification_alert_deliveries')->insert(['notification_id' => $id, 'recipient_key' => $key, 'channel' => 'push']);
        // Simulate interruption after the first 000072 column, before the migration was recorded.
        Schema::table('notification_alert_deliveries', fn (Blueprint $table) => $table->char('receipt_hash', 64)->nullable());
        $this->artisan('migrate', ['--realpath' => true, '--path' => $this->paths(72)])->assertSuccessful();
        $this->artisan('migrate')->assertSuccessful();
        $this->assertDatabaseHas('notifications', ['id' => $id, 'read_at' => $ready, 'team_id' => null]);
        $this->assertFalse(Schema::hasColumn('notifications', 'alert_channel'));
        $this->assertDatabaseHas('notification_alert_deliveries', ['notification_id' => $id, 'recipient_key' => $key, 'channel' => 'push',
            'receipt_hash' => null, 'lease_expires_at' => null]);

        $step = require database_path('legacy-migrations/2026_12_16_000072_add_notification_foreground_receipts.php');
        $step->up();
        Schema::table('notification_alert_deliveries', fn (Blueprint $table) => $table->dropColumn('receipt_hash'));
        $step->down();
        $step->down();
        $this->assertFalse(Schema::hasColumn('notification_alert_deliveries', 'lease_expires_at'));
        $this->assertDatabaseHas('notification_alert_deliveries', ['notification_id' => $id, 'recipient_key' => $key, 'channel' => 'push']);
    }

    /** @return list<string> */
    private function paths(int $end): array
    {
        return array_values(array_filter(glob(database_path('legacy-migrations/*.php')) ?: [],
            static fn (string $path): bool => basename($path) <= sprintf('2026_12_16_%06d_zzzz.php', $end)));
    }

    /** @return array<string, array{bool}> */
    public static function modes(): array
    {
        return ['teams' => [true], 'instance only' => [false]];
    }
}
