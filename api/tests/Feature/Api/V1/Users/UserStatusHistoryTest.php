<?php

namespace Tests\Feature\Api\V1\Users;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class UserStatusHistoryTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/users/status-history';

    public function test_only_enabled_first_party_admins_can_read_history(): void
    {
        $target = User::factory()->create();
        $path = self::PATH.'?user_id='.$target->public_id;

        $this->get($path, ['Accept' => 'text/html'])->assertUnauthorized()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->actingAs($target, 'web')->getJson($path)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]), 'web')
            ->getJson($path)->assertForbidden();
        $this->actingAs($this->createPortalAdmin(), 'web')
            ->getJson($path, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
    }

    public function test_history_defaults_to_an_empty_first_page_for_an_existing_user(): void
    {
        $admin = $this->createPortalAdmin();
        $target = User::factory()->create(['is_disabled' => true]);
        $this->audit($admin, $admin);

        $this->actingAs($admin, 'web')->get(self::PATH.'?user_id='.$target->public_id.'&per_page=1', ['Accept' => 'text/html'])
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
        $admin = $this->createPortalAdmin(['name' => 'Ada', 'email' => 'ada@example.test']);
        $target = User::factory()->create();
        $deletedActor = $this->createPortalAdmin(['name' => 'Sam']);
        $older = $this->audit($deletedActor, $target);
        $newer = $this->audit($admin, $target, false);
        $this->audit($admin, $deletedActor);
        $deletedActor->delete();

        $this->actingAs($admin, 'web')->getJson(self::PATH.'?user_id='.$target->public_id)
            ->assertOk()->assertExactJson([
                'data' => [
                    ['id' => $newer, 'actor_name' => 'Ada', 'old_is_disabled' => true, 'new_is_disabled' => false, 'occurred_at' => '2026-12-14T13:00:00Z', 'reason' => null, 'reason_detail' => null],
                    ['id' => $older, 'actor_name' => null, 'old_is_disabled' => false, 'new_is_disabled' => true, 'occurred_at' => '2026-12-14T13:00:00Z', 'reason' => null, 'reason_detail' => null],
                ],
                'meta' => ['current_page' => 1, 'last_page' => 1, 'per_page' => 25, 'total' => 2],
            ]);

        $this->getJson(self::PATH.'?user_id='.$deletedActor->public_id)->assertNotFound()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonMissingPath('data');
        $this->getJson(self::PATH.'?user_id=99999')->assertUnprocessable();
        $this->assertDatabaseCount('audit_log', 3);
    }

    public function test_history_paginates_without_duplicates_or_rows_for_other_targets(): void
    {
        $admin = $this->createPortalAdmin();
        $target = User::factory()->create();
        $ids = [];
        for ($i = 0; $i < 27; $i++) {
            $ids[] = $this->audit($admin, $target, $i % 2 === 0);
            $this->audit($admin, $admin);
        }

        $this->actingAs($admin, 'web');
        $path = self::PATH.'?user_id='.$target->public_id;
        $expected = array_reverse($ids);
        foreach ([1, 2, 3] as $page) {
            $response = $this->getJson($path.'&page='.$page)->assertOk()
                ->assertJsonPath('meta', ['current_page' => $page, 'last_page' => 2, 'per_page' => 25, 'total' => 27]);
            $this->assertSame(array_slice($expected, ($page - 1) * 25, 25), array_column($response->json('data'), 'id'));
        }
    }

    public function test_invalid_query_parameters_have_named_validation_errors(): void
    {
        $admin = $this->createPortalAdmin();
        $this->actingAs($admin, 'web');

        foreach (['', 'user_id=', 'user_id=0', 'user_id=-1', 'user_id=1.5', 'user_id=1e2', 'user_id=999999999999999999999', 'user_id%5B%5D=1'] as $query) {
            $this->getJson(self::PATH.'?'.$query)->assertUnprocessable()->assertJsonValidationErrors('user_id')
                ->assertHeader('Cache-Control', 'no-store, private');
        }

        foreach (['page=', 'page=0', 'page=1.5', 'page=10001', 'page%5B%5D=1'] as $query) {
            $this->getJson(self::PATH.'?user_id='.$admin->public_id.'&'.$query)->assertUnprocessable()->assertJsonValidationErrors('page');
        }
    }

    private function audit(User $actor, User $target, bool $disabled = true): int
    {
        return DB::table('audit_log')->insertGetId([
            'log_name' => 'portal_audit', 'event' => 'user_status_changed', 'description' => 'User status changed',
            'causer_type' => User::class, 'causer_id' => $actor->id,
            'subject_type' => User::class, 'subject_id' => $target->id,
            'attribute_changes' => json_encode(['old' => ['is_disabled' => ! $disabled], 'attributes' => ['is_disabled' => $disabled]], JSON_THROW_ON_ERROR),
            'created_at' => '2026-12-14 13:00:00',
        ]);
    }
}
