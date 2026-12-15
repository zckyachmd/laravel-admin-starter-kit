<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PortalUserStatusHistoryTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/users/status-history';

    public function test_only_enabled_first_party_admins_can_read_history(): void
    {
        $target = User::factory()->create();
        $path = self::PATH.'?user_id='.$target->id;

        $this->get($path, ['Accept' => 'text/html'])->assertUnauthorized()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->actingAs($target, 'web')->getJson($path)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]), 'web')
            ->getJson($path)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web')
            ->getJson($path, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
    }

    public function test_history_defaults_to_an_empty_first_page_for_an_existing_user(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $target = User::factory()->create(['is_disabled' => true]);
        $this->audit($admin, $admin);

        $this->actingAs($admin, 'web')->get(self::PATH.'?user_id='.$target->id.'&per_page=1', ['Accept' => 'text/html'])
            ->assertOk()
            ->assertHeader('Content-Type', 'application/json')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson([
                'data' => [],
                'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 0],
            ]);
    }

    public function test_history_returns_exact_redacted_fields_and_handles_deleted_actors(): void
    {
        $admin = User::factory()->create(['name' => 'Ada', 'email' => 'ada@example.test', 'is_admin' => true]);
        $target = User::factory()->create();
        $deletedActor = User::factory()->create(['name' => 'Sam', 'is_admin' => true]);
        $older = $this->audit($deletedActor, $target);
        $newer = $this->audit($admin, $target, false);
        $this->audit($admin, $deletedActor);
        $deletedActor->delete();

        $this->actingAs($admin, 'web')->getJson(self::PATH.'?user_id='.$target->id)
            ->assertOk()->assertExactJson([
                'data' => [
                    ['id' => $newer, 'actor_name' => 'Ada', 'old_is_disabled' => true, 'new_is_disabled' => false, 'occurred_at' => '2026-12-14T13:00:00Z'],
                    ['id' => $older, 'actor_name' => null, 'old_is_disabled' => false, 'new_is_disabled' => true, 'occurred_at' => '2026-12-14T13:00:00Z'],
                ],
                'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 2],
            ]);

        $this->getJson(self::PATH.'?user_id='.$deletedActor->id)->assertNotFound()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonMissingPath('data');
        $this->getJson(self::PATH.'?user_id=99999')->assertNotFound();
        $this->assertDatabaseCount('user_status_audits', 3);
    }

    public function test_history_paginates_without_duplicates_or_rows_for_other_targets(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $target = User::factory()->create();
        $ids = [];
        for ($i = 0; $i < 27; $i++) {
            $ids[] = $this->audit($admin, $target, $i % 2 === 0);
            $this->audit($admin, $admin);
        }

        $this->actingAs($admin, 'web');
        $path = self::PATH.'?user_id='.$target->id;
        $expected = array_reverse($ids);
        foreach ([1, 2, 3] as $page) {
            $response = $this->getJson($path.'&page='.$page)->assertOk()
                ->assertJsonPath('meta', ['current_page' => $page, 'last_page' => 2, 'per_page' => 25, 'total' => 27]);
            $this->assertSame(array_slice($expected, ($page - 1) * 25, 25), array_column($response->json('data'), 'id'));
        }
    }

    public function test_invalid_query_parameters_have_named_validation_errors(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $this->actingAs($admin, 'web');

        foreach (['', 'user_id=', 'user_id=0', 'user_id=-1', 'user_id=1.5', 'user_id=1e2', 'user_id=999999999999999999999', 'user_id%5B%5D=1'] as $query) {
            $this->getJson(self::PATH.'?'.$query)->assertUnprocessable()->assertJsonValidationErrors('user_id')
                ->assertHeader('Cache-Control', 'no-store, private');
        }

        foreach (['page=', 'page=0', 'page=1.5', 'page=10001', 'page%5B%5D=1'] as $query) {
            $this->getJson(self::PATH.'?user_id='.$admin->id.'&'.$query)->assertUnprocessable()->assertJsonValidationErrors('page');
        }
    }

    private function audit(User $actor, User $target, bool $disabled = true): int
    {
        return DB::table('user_status_audits')->insertGetId([
            'actor_id' => $actor->id,
            'target_id' => $target->id,
            'old_is_disabled' => ! $disabled,
            'new_is_disabled' => $disabled,
            'created_at' => '2026-12-14 13:00:00',
        ]);
    }
}
