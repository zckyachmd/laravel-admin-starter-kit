<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class RetiredImportPermissionTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_retirement_removes_only_web_import_grants_and_preserves_roles_and_history(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        $admin = $this->createPortalAdmin();
        $team = $teams ? ['team_id' => DB::table('teams')->where('slug', 'default')->value('id')] : [];
        $reserved = Role::query()->where($team)->where('name', 'admin')->sole();
        $legacy = Role::create($team + ['name' => 'legacy-import-only', 'guard_name' => 'web']);
        $kept = Role::create($team + ['name' => 'legacy-import-and-read', 'guard_name' => 'web']);
        $old = Permission::findOrCreate('users.import', 'web');
        $otherGuard = Permission::findOrCreate('users.import', 'api');
        $reserved->givePermissionTo($old);
        $legacy->givePermissionTo($old);
        $kept->givePermissionTo($old, PermissionCatalog::READ_USERS);
        DB::table('model_has_permissions')->insert($team + [
            'permission_id' => $old->id, 'model_id' => $admin->id, 'model_type' => (new User)->getMorphClass(),
        ]);

        $run = ['id' => 25, 'actor_id' => $admin->id, 'created' => 2, 'skipped' => 3, 'rejected' => 1, 'created_at' => '2026-12-16 00:00:00'];
        DB::table('user_import_runs')->insert($run);
        DB::table('audit_log')->insert(['log_name' => 'audit', 'description' => 'Historic import', 'event' => 'historical_import']);

        $migration = require database_path('migrations/2026_12_16_000060_retire_user_import_permission.php');
        $migration->up();
        $migration->up();

        $this->assertDatabaseMissing('permissions', ['id' => $old->id]);
        $this->assertDatabaseHas('permissions', ['id' => $otherGuard->id]);
        $this->assertDatabaseMissing('role_has_permissions', ['permission_id' => $old->id]);
        $this->assertDatabaseMissing('model_has_permissions', ['permission_id' => $old->id]);
        $this->assertSame([], $legacy->fresh()->permissions->pluck('name')->all());
        $this->assertSame([PermissionCatalog::READ_USERS], $kept->fresh()->permissions->pluck('name')->all());
        $this->assertEqualsCanonicalizing(PermissionCatalog::builtInPermissions(), $reserved->fresh()->permissions->pluck('name')->all());
        $this->assertDatabaseHas('user_import_runs', $run);
        $this->assertDatabaseHas('audit_log', ['event' => 'historical_import']);

        $caseVariant = Permission::findOrCreate('Users.Import', 'web');
        $migration->up();
        $this->assertDatabaseHas('permissions', ['id' => $caseVariant->id, 'name' => 'Users.Import']);
    }

    public static function modes(): array
    {
        return ['teams on' => [true], 'teams off' => [false]];
    }
}
