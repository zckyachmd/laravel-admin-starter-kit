<?php

namespace Tests\Feature\Api\V1\Portal;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class PortalActivityTest extends TestCase
{
    use RefreshDatabase;

    private const ACTIVITY = '/api/v1/activity';

    public function test_activity_exposes_redacted_profile_and_existing_status_events(): void
    {
        $admin = User::factory()->create(['is_admin' => true, 'name' => 'Before']);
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
        $admin = User::factory()->create(['is_admin' => true]);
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
        $this->actingAs(User::factory()->create(['is_admin' => true]))
            ->getJson(self::ACTIVITY, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
    }
}
