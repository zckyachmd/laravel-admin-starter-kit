<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class PlatformRoleAssignmentsTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_runtime_uses_exact_platform_assignment_without_team_or_user_flag(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();
        $super = $this->createPortalAdmin();
        $limited = User::factory()->create();
        $flagOnly = User::factory()->create(['is_admin' => true]);
        $policy = app(PortalPermissions::class);
        DB::transaction(fn () => $policy->grant($limited, PlatformRoles::APP_ADMIN));
        DB::table('users')->where('id', $super->id)->update(['is_admin' => false]);

        $this->assertTrue($policy->isSuperAdmin($super));
        foreach (PlatformRoles::grants(PlatformRoles::APP_ADMIN) as $grant) {
            $this->assertTrue($policy->allows($limited, $grant), $grant);
        }
        foreach ([PermissionCatalog::READ_USERS, PermissionCatalog::INVITE_MEMBER, PermissionCatalog::READ_AUDIT_TRAIL] as $grant) {
            $this->assertFalse($policy->allows($limited, $grant), $grant);
        }
        $this->assertFalse($policy->isSuperAdmin($limited));
        $this->assertFalse($policy->allows($flagOnly));
        $this->assertSame([$super->id, $limited->id], $policy->allowedRecipientIds([$super->id, $limited->id, $flagOnly->id], PermissionCatalog::OBSERVE_TEAMS));
        if ($teams) {
            $this->assertDatabaseMissing('team_memberships', ['user_id' => $limited->id]);
            DB::table('team_memberships')->where('user_id', $super->id)->delete();
            $this->assertTrue($policy->allows($super, PermissionCatalog::OBSERVE_TEAMS));
        }

        $appRole = PlatformRoles::registered()->where('name', PlatformRoles::APP_ADMIN)->sole();
        $appRole->givePermissionTo(PermissionCatalog::READ_USERS); // Stored grant alone may not exceed the app-admin ceiling.
        $this->assertFalse($policy->allows($limited, PermissionCatalog::READ_USERS));
        DB::table(PlatformRoles::ASSIGNMENTS)->where('user_id', $super->id)->delete();
        $this->assertFalse($policy->allows($super));
    }

    public static function modes(): array
    {
        return ['teams' => [true], 'teams off' => [false]];
    }
}
