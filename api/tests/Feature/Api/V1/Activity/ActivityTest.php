<?php

namespace Tests\Feature\Api\V1\Activity;

use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\RequestsDirectoryExports;
use Tests\TestCase;

final class ActivityTest extends TestCase
{
    use RefreshDatabase;
    use RequestsDirectoryExports;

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
        $this->assertSame(ActivityRecorder::ACTIVITY, $visit->log_name);
        $this->assertSame(['module' => 'dashboard', 'request_id' => $id], $visit->properties->all());
        $this->assertSame($admin->id, $visit->causer_id);

        $this->travel(301)->seconds();
        $this->actingAs($admin)->postJson(self::VISITS, ['module' => 'dashboard'])->assertNoContent();
        $this->assertDatabaseCount('activity_log', 4);
        $this->getJson(self::ACTIVITY)->assertOk()->assertJsonCount(4, 'data')
            ->assertJsonPath('data.0.event', 'module_visited')
            ->assertJsonPath('data.0.module', 'dashboard')
            ->assertJsonPath('data.0.actor_id', $admin->public_id)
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
        DB::table('audit_log')->insert([
            'log_name' => 'portal_audit', 'event' => 'user_status_changed', 'description' => 'User status changed',
            'causer_type' => User::class, 'causer_id' => $admin->id,
            'subject_type' => User::class, 'subject_id' => $member->id,
            'attribute_changes' => json_encode(['old' => ['is_disabled' => false], 'attributes' => ['is_disabled' => true]], JSON_THROW_ON_ERROR),
            'created_at' => now('UTC'),
        ]);

        $this->travel(1)->seconds();
        $this->actingAs($admin)->patchJson('/api/v1/account/profile', ['name' => 'After'])->assertOk();
        $this->patchJson('/api/v1/account/profile', ['name' => 'After'])->assertOk();

        $this->assertDatabaseCount('activity_log', 1);
        $this->assertDatabaseHas('activity_log', ['causer_id' => $admin->id, 'event' => ActivityRecorder::DISPLAY_NAME_CHANGED]);
        $this->getJson(self::ACTIVITY)
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'data' => [
                    ['actor_id' => $admin->public_id, 'actor_name' => 'After', 'event' => 'display_name_changed', 'occurred_at' => '2026-12-15T00:00:01Z'],
                    ['actor_id' => $admin->public_id, 'actor_name' => 'After', 'event' => 'user_deactivated', 'occurred_at' => '2026-12-15T00:00:00Z'],
                ],
                'has_more' => false,
            ]);

        $this->getJson('/api/v1/users/status-history?user_id='.$member->public_id)
            ->assertOk()->assertJsonPath('data.0.new_is_disabled', true);
    }

    public function test_activity_is_bounded_and_newest_events_come_first(): void
    {
        $admin = $this->createPortalAdmin();
        $start = now('UTC')->setDate(2026, 12, 15)->setTime(0, 0);
        foreach (range(1, 52) as $offset) {
            DB::table('activity_log')->insert($this->profileActivity($admin->id, $start->copy()->addSeconds($offset)));
        }

        $this->actingAs($admin)->getJson(self::ACTIVITY)->assertOk()
            ->assertJsonCount(50, 'data')->assertJsonPath('has_more', true)
            ->assertJsonPath('data.0.occurred_at', '2026-12-15T00:00:52Z')
            ->assertJsonPath('data.49.occurred_at', '2026-12-15T00:00:03Z');
    }

    public function test_cursor_crosses_source_ties_without_repeating_rows_and_is_bound_to_kind(): void
    {
        $admin = $this->createPortalAdmin();
        $person = User::factory()->create();
        $time = now('UTC')->setDate(2026, 12, 15)->setTime(0, 0);
        DB::table('activity_log')->insert(array_fill(0, 52, $this->profileActivity($admin->id, $time)));
        DB::table('audit_log')->insert([
            'log_name' => 'portal_audit', 'event' => 'user_status_changed', 'description' => 'Status',
            'causer_type' => User::class, 'causer_id' => $admin->id, 'subject_type' => User::class, 'subject_id' => $person->id,
            'attribute_changes' => '{"attributes":{"is_disabled":true}}', 'created_at' => $time,
        ]);
        $first = $this->actingAs($admin)->getJson(self::ACTIVITY)->assertOk()->assertJsonCount(50, 'data')
            ->assertJsonPath('data.0.event', 'user_deactivated');
        $cursor = urlencode($first->json('next_cursor'));
        $this->getJson(self::ACTIVITY.'?kind=actions&cursor='.$cursor)->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $this->getJson(self::ACTIVITY.'?cursor=invalid')->assertUnprocessable()->assertJsonValidationErrors('cursor');
        DB::table('activity_log')->insert($this->profileActivity($admin->id, $time->copy()->addSecond()));
        $this->getJson(self::ACTIVITY.'?cursor='.$cursor)->assertOk()->assertJsonCount(3, 'data')
            ->assertJsonPath('has_more', false)->assertJsonMissingPath('next_cursor')
            ->assertJsonPath('data.0.occurred_at', '2026-12-15T00:00:00Z');
    }

    public function test_bounded_scan_can_continue_past_malformed_rows(): void
    {
        $admin = $this->createPortalAdmin();
        $base = [
            'log_name' => ActivityRecorder::ACTIVITY, 'event' => ActivityRecorder::MODULE_VISITED,
            'description' => 'Visit', 'causer_type' => $admin->getMorphClass(), 'causer_id' => $admin->id,
            'created_at' => now('UTC')->startOfSecond(),
        ];
        DB::table('activity_log')->insert($base + ['properties' => '{"module":"dashboard"}']);
        foreach (array_chunk(array_fill(0, 250, $base + ['properties' => '{"module":"unlisted"}']), 50) as $chunk) {
            DB::table('activity_log')->insert($chunk);
        }

        $first = $this->actingAs($admin)->getJson(self::ACTIVITY.'?kind=visits')->assertOk()
            ->assertJsonCount(0, 'data')->assertJsonPath('has_more', true);
        $this->getJson(self::ACTIVITY.'?kind=visits&cursor='.urlencode($first->json('next_cursor')))
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.module', 'dashboard')
            ->assertJsonPath('has_more', false)->assertJsonMissingPath('next_cursor');
    }

    public function test_kind_filters_before_the_result_limit_and_rejects_invalid_values(): void
    {
        $admin = $this->createPortalAdmin();
        $start = now('UTC')->setDate(2026, 12, 15)->setTime(0, 0, 0);
        $this->travelTo($start);
        $this->runDirectoryExport($this->requestDirectoryExport($admin)->assertAccepted()->json('data.id'));
        $visits = [];
        foreach (range(1, 51) as $offset) {
            $visits[] = [
                'log_name' => ActivityRecorder::ACTIVITY,
                'event' => ActivityRecorder::MODULE_VISITED,
                'description' => 'Synthetic visit',
                'causer_type' => $admin->getMorphClass(),
                'causer_id' => $admin->id,
                'properties' => '{"module":"dashboard"}',
                'created_at' => $start->copy()->addSeconds($offset),
            ];
        }
        DB::table('activity_log')->insert($visits);

        $all = $this->getJson(self::ACTIVITY)->assertOk()->assertJsonCount(50, 'data')
            ->assertJsonPath('has_more', true)->assertJsonMissing(['event' => 'user_directory_exported']);
        $sameFilter = $this->getJson(self::ACTIVITY.'?kind=all')->assertOk()->assertJsonPath('has_more', true);
        $this->assertSame($all->json('data'), $sameFilter->json('data'));
        $this->getJson(self::ACTIVITY.'?kind=visits')->assertOk()->assertJsonCount(50, 'data')
            ->assertJsonPath('has_more', true)->assertJsonMissing(['event' => 'user_directory_exported']);
        $this->getJson(self::ACTIVITY.'?kind=actions')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('has_more', false)->assertJsonPath('data.0.event', 'user_directory_exported');
        foreach (['?kind=audit', '?kind=', '?kind[]=actions'] as $query) {
            $this->getJson(self::ACTIVITY.$query)->assertUnprocessable()->assertJsonValidationErrors('kind');
        }
    }

    public function test_activity_loads_names_for_only_visible_actors_and_only_with_users_read(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Synthetic Reader']);
        $actor = User::factory()->create(['name' => 'Current Display Name', 'email' => 'private@example.test']);
        $disabled = User::factory()->create(['name' => 'Hidden Disabled Name', 'is_disabled' => true]);
        $deleted = User::factory()->create(['name' => 'Hidden Deleted Name']);
        $outOfPage = User::factory()->create();
        $deletedId = $deleted->id;
        $deleted->delete();
        $start = now('UTC')->setDate(2026, 12, 15)->setTime(0, 0, 0);
        $rows = [$this->profileActivity($outOfPage->id, $start)];
        foreach (range(1, 48) as $offset) {
            $rows[] = $this->profileActivity($actor->id, $start->copy()->addSeconds($offset));
        }
        $rows[] = $this->profileActivity($disabled->id, $start->copy()->addSeconds(49));
        $rows[] = $this->profileActivity($deletedId, $start->copy()->addSeconds(50));
        DB::table('activity_log')->insert($rows);

        $this->actingAs($admin);
        $connection = DB::connection();
        $connection->enableQueryLog();
        $this->getJson(self::ACTIVITY.'?kind=actions')->assertOk()->assertJsonCount(50, 'data')
            ->assertJsonPath('data.0.actor_id', null)->assertJsonMissingPath('data.0.actor_name')
            ->assertJsonPath('data.1.actor_id', $disabled->public_id)->assertJsonMissingPath('data.1.actor_name')
            ->assertJsonPath('data.2.actor_name', 'Current Display Name')
            ->assertDontSee('private@example.test')->assertDontSee('Hidden Disabled Name');
        $names = collect($connection->getQueryLog())->filter(static fn (array $query): bool => str_contains(str_replace(['"', '`'], '', $query['query']), 'select name, id from users'));
        $this->assertCount(1, $names);
        $this->assertStringContainsString('in ('.$deletedId.', '.$disabled->id.', '.$actor->id.')', $names->first()['query']);
        $connection->flushQueryLog();

        Gate::before(static fn (User $actor, string $ability): ?bool => $ability === PermissionCatalog::READ_USERS ? false : null);
        $this->getJson(self::ACTIVITY.'?kind=actions')->assertOk()->assertJsonCount(50, 'data')
            ->assertJsonMissingPath('data.2.actor_name')->assertDontSee('Current Display Name');
        $this->assertFalse(collect($connection->getQueryLog())->contains(
            static fn (array $query): bool => str_contains(str_replace(['"', '`'], '', $query['query']), 'select name, id from users'),
        ));
    }

    /** @return array<string, mixed> */
    private function profileActivity(int $id, \DateTimeInterface $time): array
    {
        return ['log_name' => ActivityRecorder::ACTIVITY, 'event' => ActivityRecorder::DISPLAY_NAME_CHANGED,
            'description' => 'Synthetic name change', 'causer_id' => $id,
            'causer_type' => (new User)->getMorphClass(), 'created_at' => $time];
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
