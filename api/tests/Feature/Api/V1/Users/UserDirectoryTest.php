<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class UserDirectoryTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/users';

    public function test_instance_csv_import_routes_are_retired_but_export_remains(): void
    {
        $admin = $this->createPortalAdmin();
        $this->actingAs($admin);
        $this->postJson('/api/v1/users/import/preview')->assertNotFound();
        $this->postJson('/api/v1/users/import/apply')->assertNotFound();
        $this->getJson('/api/v1/users/import/history')->assertNotFound();
        $this->get('/api/v1/users/export')->assertOk();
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

        $this->actingAs($admin, 'web')->getJson(self::PATH)
            ->assertOk()
            ->assertExactJson([
                'data' => [
                    ['id' => $first->id, 'name' => 'Alex', 'email' => 'first@example.test', 'platform_role' => null, 'is_admin' => false, 'is_disabled' => true],
                    ['id' => $second->id, 'name' => 'Alex', 'email' => 'second@example.test', 'platform_role' => null, 'is_admin' => false, 'is_disabled' => false],
                    ['id' => $admin->id, 'name' => 'Zoe', 'email' => 'zoe@example.test', 'platform_role' => 'super-admin', 'is_admin' => true, 'is_disabled' => false],
                ],
                'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 3],
            ]);

        $this->getJson(self::PATH.'?page=2&per_page=1')->assertOk()
            ->assertJsonPath('data.0.id', $second->id)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta', ['current_page' => 2, 'last_page' => 3, 'per_page' => 1, 'total' => 3]);

        $this->getJson(self::PATH.'?page=10000&per_page=50')->assertOk()->assertExactJson([
            'data' => [],
            'meta' => ['current_page' => 10000, 'last_page' => 1, 'per_page' => 50, 'total' => 3],
        ]);
    }

    public function test_search_matches_literal_substrings_and_groups_name_and_email_under_status(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Admin', 'email' => 'admin@example.test']);
        $name = User::factory()->create(['name' => 'A% B', 'email' => 'name@example.test']);
        $email = User::factory()->create(['name' => 'Email', 'email' => 'mixed_!@example.test', 'is_disabled' => true]);
        $other = User::factory()->create(['name' => 'Ax B', 'email' => 'mixedxy@example.test']);
        User::factory()->create(['name' => 'Bert', 'email' => 'bert@example.test']);

        $this->actingAs($admin, 'web');

        foreach (['a%' => [$name->id], 'MiXED_' => [$email->id], '!' => [$email->id], ' A% ' => [$name->id]] as $search => $ids) {
            $response = $this->getJson(self::PATH.'?'.http_build_query(['q' => $search]))->assertOk();
            $this->assertSame($ids, array_column($response->json('data'), 'id'));
        }

        $this->getJson(self::PATH.'?q=MIXED&status=active')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $other->id)
            ->assertJsonPath('meta.total', 1);
        $this->getJson(self::PATH.'?q=MIXED&status=disabled')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $email->id)
            ->assertJsonPath('meta.total', 1);
        $this->getJson(self::PATH.'?q=absent')->assertOk()->assertExactJson([
            'data' => [],
            'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 0],
        ]);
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
