<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class AuditCursorTest extends TestCase
{
    use RefreshDatabase;

    public function test_cursor_continues_through_malformed_rows_and_same_timestamp_pages_without_omissions(): void
    {
        $admin = $this->createPortalAdmin();
        $row = ['log_name' => 'portal_audit', 'event' => 'console_user_two_factor_reset',
            'description' => 'Synthetic reset', 'causer_type' => $admin->getMorphClass(), 'causer_id' => $admin->id,
            'subject_type' => $admin->getMorphClass(), 'created_at' => '2026-12-16 00:00:00'];
        $subjects = User::factory()->count(52)->create();
        foreach ($subjects as $subject) {
            DB::table('audit_log')->insert($row + ['subject_id' => $subject->id]);
        }
        foreach (range(1, 250) as $_) {
            DB::table('audit_log')->insert($row + ['subject_id' => null]);
        }

        $this->actingAs($admin);
        $first = $this->getJson('/api/v1/audit-trail')->assertOk()->assertJsonCount(0, 'data')
            ->assertJsonPath('has_more', true);
        $second = $this->getJson('/api/v1/audit-trail?'.http_build_query(['cursor' => $first->json('next_cursor')]))
            ->assertOk()->assertJsonCount(50, 'data')->assertJsonPath('has_more', true);
        $last = $this->getJson('/api/v1/audit-trail?'.http_build_query(['cursor' => $second->json('next_cursor')]))
            ->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('has_more', false)->assertJsonMissingPath('next_cursor');
        $this->assertSame($subjects->pluck('public_id')->reverse()->values()->all(), array_merge(array_column($second->json('data'), 'subject_user_id'), array_column($last->json('data'), 'subject_user_id')));
        $this->getJson('/api/v1/audit-trail?cursor[]=invalid')->assertUnprocessable();
        $this->getJson('/api/v1/audit-trail?cursor=invalid')->assertUnprocessable();
    }
}
