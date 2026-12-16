<?php

namespace Tests\Feature\Api\V1\Portal;

use App\Models\User;
use App\Platform\Activity\PortalHistory;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

final class PortalActivityTest extends TestCase
{
    use RefreshDatabase;

    private const ACTIVITY = '/api/v1/activity';

    private const VISITS = '/api/v1/activity/visits';

    public function test_module_visits_are_deduplicated_and_visible_without_private_metadata(): void
    {
        config(['cache.default' => 'database']);
        $admin = $this->createPortalAdmin();
        $otherAdmin = $this->createPortalAdmin();
        $this->travelTo(now('UTC')->setDate(2026, 12, 15)->setTime(0, 0));
        $id = str_repeat('a', 32);

        $this->actingAs($admin)->withServerVariables(['PORTAL_REQUEST_ID' => $id])
            ->postJson(self::VISITS, ['module' => 'dashboard'])
            ->assertNoContent()->assertHeader('X-Request-ID', $id);
        $this->postJson(self::VISITS, ['module' => 'dashboard'])->assertNoContent();
        $this->postJson(self::VISITS, ['module' => 'users'])->assertNoContent();
        $this->actingAs($otherAdmin)->postJson(self::VISITS, ['module' => 'dashboard'])->assertNoContent();

        $this->assertDatabaseCount('activity_log', 3);
        $visit = Activity::query()->orderBy('id')->firstOrFail();
        $this->assertSame(PortalHistory::ACTIVITY, $visit->log_name);
        $this->assertSame(['module' => 'dashboard', 'request_id' => $id], $visit->properties->all());
        $this->assertSame($admin->id, $visit->causer_id);

        $this->travel(301)->seconds();
        $this->actingAs($admin)->postJson(self::VISITS, ['module' => 'dashboard'])->assertNoContent();
        $this->assertDatabaseCount('activity_log', 4);
        $this->getJson(self::ACTIVITY)->assertOk()->assertJsonCount(4, 'data')
            ->assertJsonPath('data.0.event', 'module_visited')
            ->assertJsonPath('data.0.module', 'dashboard')
            ->assertJsonPath('data.0.actor_id', $admin->id)
            ->assertJsonMissingPath('data.0.request_id');
        $this->getJson('/api/v1/audit-trail')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_module_visits_reject_guests_extra_data_and_insufficient_permissions(): void
    {
        $this->postJson(self::VISITS, ['module' => 'dashboard'])->assertUnauthorized();
        $this->actingAs(User::factory()->create())->postJson(self::VISITS, ['module' => 'dashboard'])->assertForbidden();
        $this->actingAs($this->createPortalAdmin());
        $this->postJson(self::VISITS.'?module=dashboard', [])->assertUnprocessable();
        $this->postJson(self::VISITS, ['module' => '/users?secret=value'])->assertUnprocessable();
        $this->postJson(self::VISITS, ['module' => 'dashboard', 'actor_id' => 123])->assertUnprocessable();

        Gate::before(static fn (User $actor, string $ability): ?bool => in_array($ability, [
            PermissionCatalog::READ_USERS,
            PermissionCatalog::READ_DIAGNOSTICS,
            PermissionCatalog::READ_ACCESS_CATALOG,
            PermissionCatalog::MANAGE_OWN_ACCOUNT,
            PermissionCatalog::READ_ACTIVITY,
        ], true) ? false : null);
        foreach (['users', 'diagnostics', 'settings', 'account'] as $module) {
            $this->postJson(self::VISITS, ['module' => $module])->assertForbidden();
        }
        $this->assertDatabaseCount('activity_log', 0);
        $this->postJson(self::VISITS, ['module' => 'help'])->assertNoContent();
        $this->getJson(self::ACTIVITY)->assertForbidden();
    }

    public function test_visit_requires_same_origin_and_csrf_even_for_a_valid_portal_session(): void
    {
        $this->actingAs($this->createPortalAdmin());
        $this->app->instance('env', 'local');
        $token = str_repeat('x', 40);
        $this->withSession(['_token' => $token]);
        $body = ['module' => 'dashboard'];
        $this->postJson(self::VISITS, $body)->assertStatus(419);
        $encrypter = app('encrypter');
        $headers = ['X-XSRF-TOKEN' => $encrypter->encrypt(CookieValuePrefix::create('XSRF-TOKEN', $encrypter->getKey()).$token, false)];
        $this->postJson(self::VISITS, $body, $headers + ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
        $this->postJson(self::VISITS, $body, $headers)->assertNoContent();
        $this->assertDatabaseCount('activity_log', 1);
    }

    public function test_activity_exposes_redacted_profile_and_existing_status_events(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Before']);
        $member = User::factory()->create();

        $this->travelTo(now('UTC')->setDate(2026, 12, 15)->setTime(0, 0, 0));
        DB::table('user_status_audits')->insert([
            'actor_id' => $admin->id,
            'target_id' => $member->id,
            'old_is_disabled' => false,
            'new_is_disabled' => true,
            'created_at' => now('UTC'),
        ]);

        $this->travel(1)->seconds();
        $this->actingAs($admin)->patchJson('/api/v1/account/profile', ['name' => 'After'])->assertOk();
        $this->patchJson('/api/v1/account/profile', ['name' => 'After'])->assertOk();

        $this->assertDatabaseCount('account_profile_audits', 1);
        $this->assertDatabaseHas('account_profile_audits', ['actor_id' => $admin->id]);
        $this->getJson(self::ACTIVITY)
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'data' => [
                    ['actor_id' => $admin->id, 'event' => 'display_name_changed', 'occurred_at' => '2026-12-15T00:00:01Z'],
                    ['actor_id' => $admin->id, 'event' => 'user_deactivated', 'occurred_at' => '2026-12-15T00:00:00Z'],
                ],
                'has_more' => false,
            ]);

        $this->getJson('/api/v1/users/status-history?user_id='.$member->id)
            ->assertOk()->assertJsonPath('data.0.new_is_disabled', true);
    }

    public function test_activity_is_bounded_and_newest_events_come_first(): void
    {
        $admin = $this->createPortalAdmin();
        $start = now('UTC')->setDate(2026, 12, 15)->setTime(0, 0);
        foreach (range(1, 52) as $offset) {
            DB::table('account_profile_audits')->insert([
                'actor_id' => $admin->id, 'created_at' => $start->copy()->addSeconds($offset),
            ]);
        }

        $this->actingAs($admin)->getJson(self::ACTIVITY)->assertOk()
            ->assertJsonCount(50, 'data')->assertJsonPath('has_more', true)
            ->assertJsonPath('data.0.occurred_at', '2026-12-15T00:00:52Z')
            ->assertJsonPath('data.49.occurred_at', '2026-12-15T00:00:03Z');
    }

    public function test_activity_requires_an_enabled_admin_and_does_not_change_public_health(): void
    {
        $this->getJson('/api/v1/health')->assertOk();
        $this->get('/up')->assertOk();
        $this->getJson(self::ACTIVITY)->assertUnauthorized();
        $this->actingAs(User::factory()->create())->getJson(self::ACTIVITY)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]))
            ->getJson(self::ACTIVITY)->assertForbidden();
        $this->actingAs($this->createPortalAdmin())
            ->getJson(self::ACTIVITY, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
    }
}
