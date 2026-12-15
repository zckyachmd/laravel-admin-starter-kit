<?php

namespace Tests\Feature\Api\V1\Notifications;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class PortalNotificationRecipientPermissionsTest extends TestCase
{
    #[DataProvider('teamsModes')]
    public function test_batch_eligibility_matches_account_policy_without_per_recipient_queries(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate')->assertSuccessful();
        $permissions = app(PortalPermissions::class);
        $eligible = $this->createPortalAdmin();
        $disabled = $this->createPortalAdmin(['is_disabled' => true]);
        $needsSetup = $this->createPortalAdmin(['requires_setup' => true]);
        $unassigned = User::factory()->create(['is_admin' => true]);
        $regular = User::factory()->create();
        $mixed = $this->createPortalAdmin();
        $noMembership = $this->createPortalAdmin();
        $extra = collect(range(1, 12))->map(fn () => $this->createPortalAdmin());
        $scope = $permissions->roleDefinitionScope();
        $this->assertNotNull($scope);
        $role = Role::query()->create($scope + ['name' => 'secondary', 'guard_name' => 'web']);
        DB::table(config('permission.table_names.model_has_roles'))->insert($scope + [
            'role_id' => $role->id,
            'model_id' => $mixed->id,
            'model_type' => $mixed->getMorphClass(),
        ]);
        if ($teams) {
            DB::table('portal_team_memberships')->where('user_id', $noMembership->id)->delete();
        }

        $accounts = collect([$eligible, $disabled, $needsSetup, $unassigned, $regular, $mixed, $noMembership])->concat($extra);
        $ids = $accounts->pluck('id')->all();
        $capability = PermissionCatalog::CHANGE_MEMBER_STATUS;
        $expected = $accounts->filter(fn (User $account): bool => $permissions->allows($account, $capability))->pluck('id')->all();
        $this->assertCount($teams ? 13 : 14, $expected);

        DB::flushQueryLog();
        DB::enableQueryLog();
        try {
            $actual = $permissions->allowedRecipientIds([...$ids, $eligible->id, max($ids) + 1], $capability);
            $this->assertEqualsCanonicalizing($expected, $actual);
            $this->assertLessThanOrEqual(4, count(DB::getQueryLog()));
        } finally {
            DB::disableQueryLog();
            DB::flushQueryLog();
        }

        $this->assertSame([], $permissions->allowedRecipientIds($ids, 'unavailable.permission'));
        DB::table('first_admin_claims')->where('id', 1)->update(['permission_catalog_ready_at' => null]);
        $this->assertSame([], $permissions->allowedRecipientIds($ids, $capability));
    }

    /** @return array<string, array{bool}> */
    public static function teamsModes(): array
    {
        return ['teams on' => [true], 'teams off' => [false]];
    }
}
