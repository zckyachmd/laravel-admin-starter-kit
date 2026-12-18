<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PlatformRoles;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\RequestsDirectoryExports;
use Tests\TestCase;

class UserDirectoryTest extends TestCase
{
    use RefreshDatabase;
    use RequestsDirectoryExports;

    private const PATH = '/api/v1/users';

    public function test_instance_csv_import_routes_are_retired_but_export_remains(): void
    {
        $admin = $this->createPortalAdmin();
        $this->actingAs($admin);
        $this->postJson('/api/v1/users/import/preview')->assertNotFound();
        $this->postJson('/api/v1/users/import/apply')->assertNotFound();
        $this->getJson('/api/v1/users/import/history')->assertNotFound();
        $this->get('/api/v1/users/export')->assertNotFound();
        $this->requestDirectoryExport($admin)->assertAccepted();
    }

    public function test_access_requires_an_enabled_admin_and_first_party_request(): void
    {
        $this->get(self::PATH, ['Accept' => 'text/html'])->assertUnauthorized();

        $member = User::factory()->create();
        $disabledAdmin = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $admin = $this->createPortalAdmin();

        $this->actingAs($member, 'web')->get(self::PATH)->assertForbidden();
        $this->actingAs($disabledAdmin, 'web')->get(self::PATH)->assertForbidden();

        $this->actingAs($admin, 'web');
        foreach (['same-site', 'cross-site'] as $site) {
            $this->get(self::PATH, ['Sec-Fetch-Site' => $site])->assertForbidden();
        }

        $this->get(self::PATH, ['Accept' => 'text/html', 'Sec-Fetch-Site' => 'same-origin'])
            ->assertOk()
            ->assertHeader('Content-Type', 'application/json')
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_results_have_exact_fields_and_are_ordered_by_name_then_id(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Zoe', 'email' => 'zoe@example.test']);
        $first = User::factory()->create(['name' => 'Alex', 'email' => 'first@example.test', 'is_disabled' => true]);
        $second = User::factory()->create(['name' => 'Alex', 'email' => 'second@example.test']);

        $stats = ['total' => 3, 'active' => 2, 'disabled' => 1, 'requires_setup' => 0];
        $security = ['email_verified' => true, 'passkey_configured' => false, 'totp_configured' => false];
        $this->actingAs($admin, 'web')->getJson(self::PATH)->assertOk()->assertExactJson([
            'data' => [
                ['id' => $first->public_id, 'created_at' => $first->created_at->toISOString(), 'last_login_at' => null, 'last_seen_at' => null, 'name' => 'Alex', 'email' => 'first@example.test', 'platform_role' => null, 'is_admin' => false, 'is_disabled' => true, 'security' => $security, 'status_revision' => 0],
                ['id' => $second->public_id, 'created_at' => $second->created_at->toISOString(), 'last_login_at' => null, 'last_seen_at' => null, 'name' => 'Alex', 'email' => 'second@example.test', 'can_open_security' => true, 'platform_role' => null, 'is_admin' => false, 'is_disabled' => false, 'security' => $security, 'status_revision' => 0],
                ['id' => $admin->public_id, 'created_at' => $admin->created_at->toISOString(), 'last_login_at' => null, 'last_seen_at' => null, 'name' => 'Zoe', 'email' => 'zoe@example.test', 'platform_role' => 'super-admin', 'is_admin' => true, 'is_disabled' => false, 'security' => $security, 'status_revision' => 0],
            ],
            'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 3, 'stats' => $stats, 'can_change_status' => true],
        ]);

        $this->getJson(self::PATH.'?page=2&per_page=1')->assertOk()
            ->assertJsonPath('data.0.id', $second->public_id)->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.stats', $stats)->assertJsonPath('meta.current_page', 2)->assertJsonPath('meta.last_page', 3);

        $this->getJson(self::PATH.'?page=10000&per_page=50')->assertOk()
            ->assertJsonCount(0, 'data')->assertJsonPath('meta.current_page', 10000);
        $descending = $this->getJson(self::PATH.'?sort=name_desc')->assertOk();
        $this->assertSame([$admin->public_id, $first->public_id, $second->public_id], array_column($descending->json('data'), 'id'));
        $this->getJson(self::PATH.'?team_id=1')->assertUnprocessable();
    }

    public function test_security_assistance_affordance_is_distinct_from_status_data_and_protects_targets(): void
    {
        $helper = $this->createPortalAdmin(['name' => 'Helper']);
        $target = User::factory()->create(['name' => 'Target']);
        $disabled = User::factory()->create(['name' => 'Disabled', 'is_disabled' => true]);
        $privileged = User::factory()->create(['name' => 'Privileged', 'is_admin' => true]);
        $this->actingAs($helper, 'web');

        Gate::define(PermissionCatalog::CHANGE_MEMBER_STATUS, fn (User $user): bool => false);
        Gate::define(PermissionCatalog::RESEND_USER_VERIFICATION, fn (User $user): bool => $user->is($helper));
        Gate::define(PermissionCatalog::RECOVER_USER_SIGN_IN, fn (User $user): bool => false);

        $this->getJson(self::PATH.'?q=Target')->assertOk()
            ->assertJsonPath('data.0.can_open_security', true)
            ->assertJsonMissingPath('data.0.security')->assertJsonMissingPath('data.0.status_revision')
            ->assertJsonPath('meta.can_change_status', false);
        $this->getJson(self::PATH.'/'.$target->public_id)->assertOk()
            ->assertJsonPath('data.can_open_security', true)->assertJsonMissingPath('data.security');
        foreach ([$helper, $disabled, $privileged] as $protected) {
            $this->getJson(self::PATH.'/'.$protected->public_id)->assertOk()->assertJsonMissingPath('data.can_open_security');
        }
        Gate::define(PermissionCatalog::RESEND_USER_VERIFICATION, fn (User $user): bool => false);
        Gate::define(PermissionCatalog::RECOVER_USER_SIGN_IN, fn (User $user): bool => $user->is($helper));
        $this->getJson(self::PATH.'/'.$target->public_id)->assertOk()->assertJsonPath('data.can_open_security', true);
        Gate::define(PermissionCatalog::RECOVER_USER_SIGN_IN, fn (User $user): bool => false);
        $this->getJson(self::PATH.'/'.$target->public_id)->assertOk()->assertJsonMissingPath('data.can_open_security');
    }

    public function test_role_filter_uses_the_displayed_application_role_and_preserves_global_summary(): void
    {
        $admin = $this->createPortalAdmin();
        $fallback = User::factory()->create(['is_admin' => true]);
        $member = User::factory()->create();
        $this->actingAs($admin, 'web');

        $this->getJson(self::PATH.'?role=super-admin')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $admin->public_id)->assertJsonPath('meta.stats.total', 3);
        $this->getJson(self::PATH.'?role=admin&pagination=cursor')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $fallback->public_id)->assertJsonPath('meta.total', 1);
        $this->getJson(self::PATH.'?role=user')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $member->public_id);
        $this->getJson(self::PATH.'?role=app-admin')->assertOk()->assertJsonCount(0, 'data');
        $invalid = $this->getJson(self::PATH.'?role=team-admin')->assertUnprocessable()
            ->assertJsonStructure(['message', 'errors' => ['role']])->assertJsonValidationErrors('role');
        $this->assertMatchesRegularExpression('/^[a-f0-9]{32}$/', (string) $invalid->headers->get('X-Request-ID'));
    }

    public function test_column_sorting_uses_status_rank_null_last_and_deterministic_ties(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Viewer']);
        $first = User::factory()->create(['name' => 'Target A', 'last_login_at' => '2026-12-17 09:00:00', 'created_at' => '2026-12-16 09:00:00']);
        $second = User::factory()->create(['name' => 'Target B', 'last_login_at' => '2026-12-17 09:00:00', 'created_at' => '2026-12-16 09:00:00', 'is_disabled' => true]);
        $third = User::factory()->create(['name' => 'Target C', 'last_login_at' => null, 'created_at' => '2026-12-15 09:00:00', 'requires_setup' => true, 'is_disabled' => true]);
        $fourth = User::factory()->create(['name' => 'Target D', 'last_login_at' => '2026-12-16 09:00:00', 'created_at' => '2026-12-17 09:00:00']);
        $this->actingAs($admin, 'web');

        foreach ([
            'status_asc' => [$first, $fourth, $second, $third],
            'status_desc' => [$third, $second, $first, $fourth],
            'last_login_at_asc' => [$fourth, $first, $second, $third],
            'last_login_at_desc' => [$first, $second, $fourth, $third],
            'created_at_asc' => [$third, $first, $second, $fourth],
            'created_at_desc' => [$fourth, $first, $second, $third],
        ] as $sort => $expected) {
            $response = $this->getJson(self::PATH.'?q=Target&sort='.$sort)->assertOk();
            $this->assertSame(array_map(fn (User $user): string => $user->public_id, $expected), array_column($response->json('data'), 'id'));
        }
        $this->getJson(self::PATH.'?sort=last_seen_at_asc')->assertUnprocessable()->assertJsonValidationErrors('sort');
    }

    public function test_non_name_cursors_seek_across_nulls_and_ties_in_both_directions(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Viewer']);
        User::factory()->count(12)->create(['name' => 'Target', 'last_login_at' => '2026-12-17 09:00:00', 'is_disabled' => true]);
        User::factory()->count(11)->create(['name' => 'Target', 'last_login_at' => null]);
        $this->actingAs($admin, 'web');
        foreach (['last_login_at_asc', 'last_login_at_desc', 'status_desc', 'created_at_desc'] as $sort) {
            $url = self::PATH.'?q=Target&pagination=cursor&per_page=10&sort=';
            $expected = $this->getJson(self::PATH.'?q=Target&sort='.$sort)->assertOk()->json('data');
            $first = $this->getJson($url.$sort)->assertOk();
            $second = $this->getJson($url.$sort.'&cursor='.urlencode($first->json('meta.next_cursor')))->assertOk();
            $third = $this->getJson($url.$sort.'&cursor='.urlencode($second->json('meta.next_cursor')))->assertOk();
            $this->assertSame(array_column($expected, 'id'), array_column([...$first->json('data'), ...$second->json('data'), ...$third->json('data')], 'id'));
            $this->getJson($url.$sort.'&cursor='.urlencode($second->json('meta.prev_cursor')))->assertOk()->assertJsonPath('data', $first->json('data'));
            $this->getJson($url.'name_asc&cursor='.urlencode($first->json('meta.next_cursor')))->assertUnprocessable();
        }
    }

    public function test_search_matches_literal_substrings_and_groups_name_and_email_under_status(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Admin', 'email' => 'admin@example.test']);
        $name = User::factory()->create(['name' => 'A% B', 'email' => 'name@example.test']);
        $email = User::factory()->create(['name' => 'Email', 'email' => 'mixed_!@example.test', 'is_disabled' => true]);
        $other = User::factory()->create(['name' => 'Ax B', 'email' => 'mixedxy@example.test']);
        User::factory()->create(['name' => 'Bert', 'email' => 'bert@example.test']);

        $this->actingAs($admin, 'web');

        foreach (['a%' => [$name->public_id], 'MiXED_' => [$email->public_id], '!' => [$email->public_id], ' A% ' => [$name->public_id]] as $search => $ids) {
            $response = $this->getJson(self::PATH.'?'.http_build_query(['q' => $search]))->assertOk();
            $this->assertSame($ids, array_column($response->json('data'), 'id'));
        }

        $this->getJson(self::PATH.'?q=MIXED&status=active')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $other->public_id)
            ->assertJsonPath('meta.total', 1);
        $this->getJson(self::PATH.'?q=MIXED&status=disabled')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $email->public_id)
            ->assertJsonPath('meta.total', 1);
        $this->getJson(self::PATH.'?q=absent')->assertOk()->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.total', 0)->assertJsonPath('meta.stats.total', 5);
    }

    public function test_security_is_limited_to_boolean_flags_and_status_management_permission(): void
    {
        $admin = $this->createPortalAdmin();
        $target = User::factory()->unverified()->create(['name' => 'Fixture Indicators']);
        $target->forceFill([
            'two_factor_secret' => 'synthetic-secret-redaction-fixture', 'two_factor_confirmed_at' => now(),
        ])->save();
        $target->passkeys()->create(['name' => 'Unreturned key label', 'credential_id' => 'YQ', 'credential' => []]);

        $url = self::PATH.'?q=Fixture+Indicators';
        $this->actingAs($admin)->getJson($url)->assertOk()->assertJsonPath('data.0.security', [
            'email_verified' => false, 'passkey_configured' => true, 'totp_configured' => true,
        ])->assertDontSee('synthetic-secret-redaction-fixture')->assertDontSee('Unreturned key label');
        PlatformRoles::registered()->where('name', 'super-admin')->sole()
            ->revokePermissionTo(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $this->getJson($url)->assertOk()->assertJsonMissingPath('data.0.security')->assertJsonMissingPath('data.0.status_revision')
            ->assertJsonPath('meta.can_change_status', false);
    }

    public function test_seek_pages_use_stable_order_and_return_only_the_filtered_slice(): void
    {
        $admin = $this->createPortalAdmin();
        $accounts = User::factory()->count(13)->create(['name' => 'Directory fixture A']);
        $other = User::factory()->count(10)->create(['name' => 'Directory fixture Z']);
        User::factory()->create(['name' => 'Directory fixture disabled', 'is_disabled' => true]);
        $this->actingAs($admin);

        foreach (['name_asc', 'name_desc'] as $sort) {
            $query = ['pagination' => 'cursor', 'per_page' => 10, 'q' => 'Directory fixture',
                'status' => 'active', 'sort' => $sort];
            $page = fn (array $extra = []) => $this->getJson(self::PATH.'?'.http_build_query($extra + $query));
            $expected = ($sort === 'name_asc' ? $accounts->concat($other) : $other->concat($accounts))->pluck('public_id')->all();
            $first = $page()->assertOk()->assertJsonPath('meta.total', 23)->assertJsonPath('meta.stats.total', 25)
                ->assertJsonPath('meta.prev_cursor', null)->assertJsonPath('meta.current_page', 1);
            $this->assertSame(array_slice($expected, 0, 10), array_column($first->json('data'), 'id'));
            $cursor = $first->json('meta.next_cursor');
            $this->assertIsString($cursor);
            $second = $page(['cursor' => $cursor])->assertOk()->assertJsonPath('meta.current_page', 2);
            $this->assertSame(array_slice($expected, 10, 10), array_column($second->json('data'), 'id'));
            $third = $page(['cursor' => $second->json('meta.next_cursor')])->assertOk()
                ->assertJsonPath('meta.current_page', 3)->assertJsonPath('meta.next_cursor', null);
            $this->assertSame(array_slice($expected, 20), array_column($third->json('data'), 'id'));
            $back = $page(['cursor' => $second->json('meta.prev_cursor')])->assertOk()->assertJsonPath('meta.prev_cursor', null);
            $this->assertSame(array_slice($expected, 0, 10), array_column($back->json('data'), 'id'));

            foreach ([['q' => 'Another filter'], ['per_page' => 50], ['status' => 'disabled'], ['page' => 2]] as $changes) {
                $page($changes + ['cursor' => $cursor])->assertUnprocessable();
            }
            $page(['cursor' => 'malformed-token'])->assertUnprocessable()->assertJsonValidationErrors('cursor');
        }

        $this->getJson(self::PATH.'?pagination=cursor')->assertOk()->assertJsonPath('meta.per_page', 25);
        $this->getJson(self::PATH.'?pagination=cursor&per_page=5')->assertUnprocessable()->assertJsonValidationErrors('per_page');
        $this->getJson(self::PATH.'?cursor=unused')->assertUnprocessable()->assertJsonValidationErrors('cursor');
    }

    public function test_cursor_accepts_full_length_multilingual_names(): void
    {
        $admin = $this->createPortalAdmin();
        User::factory()->count(11)->create(['name' => 'Fixture '.str_repeat('🌱', 247)]);
        $url = self::PATH.'?pagination=cursor&per_page=10&q=Fixture';
        $cursor = $this->actingAs($admin)->getJson($url)->assertOk()->json('meta.next_cursor');
        $this->assertIsString($cursor);
        $this->getJson($url.'&'.http_build_query(['cursor' => $cursor]))->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_cursor_is_bound_to_the_authorized_account(): void
    {
        $admin = $this->createPortalAdmin();
        $secondAdmin = $this->createPortalAdmin();
        User::factory()->count(11)->create();
        $url = self::PATH.'?pagination=cursor&per_page=10';
        $token = $this->actingAs($admin)->getJson($url)->assertOk()->json('meta.next_cursor');
        $this->assertIsString($token);
        $this->actingAs($secondAdmin)->getJson($url.'&'.http_build_query(['cursor' => $token]))
            ->assertUnprocessable()->assertJsonValidationErrors('cursor');
    }

    public function test_detail_projection_requires_directory_permission_and_exposes_only_known_fields(): void
    {
        $target = User::factory()->create(['username' => 'directory-fixture']);
        $path = self::PATH.'/'.$target->public_id;
        $this->getJson($path)->assertUnauthorized();
        $this->actingAs($target)->getJson($path)->assertForbidden();

        $admin = $this->createPortalAdmin();
        $this->actingAs($admin)->getJson($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.username', 'directory-fixture')
            ->assertJsonPath('data.status_revision', 0)
            ->assertJsonMissingPath('data.password')->assertJsonMissingPath('data.two_factor_secret');
        $this->getJson(self::PATH.'/999999999')->assertNotFound();

        PlatformRoles::registered()->where('name', 'super-admin')->sole()
            ->revokePermissionTo(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $this->getJson($path)->assertOk()->assertJsonMissingPath('data.security')->assertJsonMissingPath('data.status_revision');
    }

    #[DataProvider('invalidQueryParameters')]
    public function test_invalid_parameters_return_json_validation_errors(array $query, string $field): void
    {
        $admin = $this->createPortalAdmin();

        $this->actingAs($admin, 'web')->get(self::PATH.'?'.http_build_query($query), ['Accept' => 'text/html'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors($field);
    }

    public static function invalidQueryParameters(): array
    {
        return [
            'search array' => [['q' => ['name']], 'q'],
            'search length' => [['q' => str_repeat('é', 101)], 'q'],
            'status enum' => [['status' => 'pending'], 'status'],
            'empty status' => [['status' => ''], 'status'],
            'page minimum' => [['page' => '0'], 'page'],
            'page maximum' => [['page' => '10001'], 'page'],
            'page integer' => [['page' => '1.5'], 'page'],
            'page size minimum' => [['per_page' => '0'], 'per_page'],
            'page size maximum' => [['per_page' => '51'], 'per_page'],
        ];
    }
}
