<?php

namespace Tests\Feature\Api\V1\Users;

use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Models\User;
use App\Platform\Auth\SessionRealtime;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class UserStatusTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'session.driver' => 'database',
            'session.connection' => null,
            'session.table' => 'sessions',
            'session.lottery' => [0, 100],
        ]);
    }

    public function test_transitions_revoke_only_target_credentials_and_audit_once_per_change(): void
    {
        $this->enableSessionRealtime();
        Queue::fake();
        $this->freezeSecond();
        $actor = $this->signIn();
        $target = User::factory()->create(['remember_token' => 'fixture-target-token']);
        $other = User::factory()->create(['remember_token' => 'fixture-other-token']);
        $this->withCredentials()->withCookie(config('session.cookie'), str_repeat('a', 40));
        $this->sessionRow($actor, 'a');
        $this->sessionRow($target, 't');
        $this->sessionRow($other, 'o');
        $path = $this->path($target->public_id);

        $this->patchJson($path, $this->changeBody(true))
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => [
                'id' => $target->public_id,
                'name' => $target->name,
                'email' => $target->email,
                'is_admin' => false,
                'is_disabled' => true,
                'status_revision' => 1,
            ]]);
        $this->assertNull($target->refresh()->remember_token);
        $this->assertDatabaseMissing('sessions', ['user_id' => $target->id]);
        Queue::assertPushedOn('portal-realtime', BroadcastSessionRevoked::class,
            fn (BroadcastSessionRevoked $job): bool => $job->channel === SessionRealtime::channel(str_repeat('t', 40)));
        Queue::assertCount(1);
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => $actor->id,
            'subject_id' => $target->id,
            'event' => 'user_status_changed',
            'attribute_changes->old->is_disabled' => false,
            'attribute_changes->attributes->is_disabled' => true,
            'properties->reason' => 'policy',
            'properties->reason_detail' => 'Approved synthetic status change.',
            'created_at' => now()->toDateTimeString(),
        ]);

        $this->getJson('/api/v1/users/status-history?user_id='.$target->public_id)->assertOk()
            ->assertJsonPath('data.0.reason', 'policy')
            ->assertJsonPath('data.0.reason_detail', 'Approved synthetic status change.');

        $updatedAt = $target->updated_at;
        $this->travel(1)->seconds();
        $this->sessionRow($target, 't'); // A leftover row must be purged when the account is re-enabled.
        $this->patchJson($path, $this->changeBody(true, 1))->assertOk();
        $this->assertEquals($updatedAt, $target->refresh()->updated_at);
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        Queue::assertCount(1);
        $this->assertDatabaseCount('audit_log', 1);

        $target->forceFill(['remember_token' => 'fixture-stale-token'])->save();
        $this->patchJson($path, $this->changeBody(false, 1))->assertOk()->assertJsonPath('data.is_disabled', false)
            ->assertJsonPath('data.status_revision', 2);
        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertNull($target->remember_token);
        $this->assertDatabaseMissing('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => $actor->id,
            'subject_id' => $target->id,
            'event' => 'user_status_changed',
            'attribute_changes->old->is_disabled' => true,
            'attribute_changes->attributes->is_disabled' => false,
            'created_at' => now()->toDateTimeString(),
        ]);

        $this->patchJson($path, $this->changeBody(false, 2))->assertOk();
        $this->assertDatabaseCount('audit_log', 2);
        $this->assertDatabaseHas('sessions', ['id' => str_repeat('a', 40), 'user_id' => $actor->id]);
        $this->assertDatabaseHas('sessions', ['id' => str_repeat('o', 40), 'user_id' => $other->id]);
        $this->assertSame('fixture-other-token', $other->refresh()->getRememberToken());
    }

    public function test_status_confirmation_requires_current_revision_and_intended_actor(): void
    {
        $actor = $this->signIn();
        $target = User::factory()->create();
        $path = $this->path($target->public_id);
        $this->getJson('/api/v1/users?q='.urlencode($target->email))->assertOk()->assertJsonPath('data.0.status_revision', 0);
        $this->patchJson($path, $this->changeBody(true), ['X-Expected-Account' => $target->public_id])->assertConflict();
        $this->assertDatabaseEmpty('audit_log');

        $this->patchJson($path, $this->changeBody(true), ['X-Expected-Account' => $actor->public_id])
            ->assertOk()->assertJsonPath('data.status_revision', 1);
        $this->patchJson($path, $this->changeBody(false, 1))->assertOk()->assertJsonPath('data.status_revision', 2);

        // The status has cycled back to active, but the first confirmation remains stale.
        $this->patchJson($path, $this->changeBody(true, 0))->assertConflict();
        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertSame(2, $target->status_revision);
        $this->assertDatabaseCount('audit_log', 2);
    }

    #[DataProvider('invalidBodies')]
    public function test_requires_exact_json_boolean(string $body, string $contentType = 'application/json'): void
    {
        $actor = $this->signIn();
        $target = User::factory()->create();

        $this->call('PATCH', $this->path($target->public_id).'?is_disabled=true', [], [], [], [
            'CONTENT_TYPE' => $contentType,
            'HTTP_X_EXPECTED_ACCOUNT' => $actor->public_id,
        ], $body)->assertUnprocessable()->assertHeader('Cache-Control', 'no-store, private');

        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public static function invalidBodies(): array
    {
        return [
            ['{}'],
            ['{"is_disabled":null}'],
            ['{"is_disabled":0}'],
            ['{"is_disabled":1}'],
            ['{"is_disabled":"true"}'],
            ['{"is_disabled":"0"}'],
            ['{"is_disabled":[]}'],
            ['{"is_disabled":true,"is_admin":true}'],
            ['[true]'],
            ['{"is_disabled":true'],
            ['{"is_disabled":true}', 'text/plain'],
        ];
    }

    public function test_reason_and_specific_detail_are_required(): void
    {
        $this->signIn();
        $target = User::factory()->create();
        $path = $this->path($target->public_id);
        $this->patchJson($path, ['is_disabled' => true])->assertUnprocessable()
            ->assertJsonValidationErrors(['status.reason', 'status.reason_detail']);
        $this->patchJson($path, ['is_disabled' => true, 'reason' => 'bad', 'reason_detail' => '  '])
            ->assertUnprocessable()->assertJsonValidationErrors(['status.reason', 'status.reason_detail']);
        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_access_origin_and_fresh_actor_checks(): void
    {
        $target = User::factory()->create();
        $path = $this->path($target->public_id);
        $body = $this->changeBody(true);

        $this->patchJson($path, $body)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        $this->actingAs($target, 'web')->patchJson($path, $body)->assertForbidden();
        $this->actingAs(User::factory()->create(['is_admin' => true, 'is_disabled' => true]), 'web')
            ->patchJson($path, $body)->assertForbidden();

        $actor = $this->signIn();
        $this->patchJson($path, $body, ['Sec-Fetch-Site' => 'same-site'])->assertForbidden();
        $this->patchJson($path, $body, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
        $this->patchJson($path, $body, ['Origin' => 'https://other.example'])->assertForbidden();

        DB::table('platform_role_assignments')->where('user_id', $actor->id)->delete();
        $this->patchJson($path, $body)->assertForbidden();
        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_protects_self_and_other_admins_and_returns_404_for_missing_user(): void
    {
        $actor = $this->signIn();
        $admin = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $this->patchJson($this->path($actor->public_id), $this->changeBody(false))->assertConflict();
        $this->patchJson($this->path($admin->public_id), $this->changeBody(false))->assertConflict();
        $this->patchJson($this->path((string) \Illuminate\Support\Str::uuid7()), $this->changeBody(true))->assertNotFound();
        $this->assertTrue($admin->refresh()->is_disabled);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_csrf_token_is_required_even_with_same_origin_metadata(): void
    {
        $this->signIn();
        $target = User::factory()->create();
        $this->withCredentials()->withCookie(config('session.cookie'), str_repeat('a', 40));
        $csrf = $this->getJson('/api/v1/users')->assertOk()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $headers = ['Sec-Fetch-Site' => 'same-origin'];
        $body = $this->changeBody(true);
        $path = $this->path($target->public_id);
        $this->patchJson($path, $body, $headers)->assertStatus(419)->assertHeader('Cache-Control', 'no-store, private');
        $this->patchJson($path, $body, $headers + ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        $this->assertDatabaseCount('audit_log', 0);
        $this->patchJson($path, $body, $headers + ['X-XSRF-TOKEN' => $csrf])->assertOk();
    }

    public function test_rate_limit_is_shared_across_targets_but_independent_per_admin(): void
    {
        $this->signIn();
        $first = User::factory()->create();
        $second = User::factory()->create();

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->patchJson($this->path($first->public_id), $this->changeBody(false))->assertOk();
        }
        $this->patchJson($this->path($second->public_id), $this->changeBody(true))
            ->assertTooManyRequests()->assertHeader('Cache-Control', 'no-store, private');
        $this->signIn();
        $this->patchJson($this->path($second->public_id), $this->changeBody(true))->assertOk();
        $this->assertDatabaseCount('audit_log', 1);
    }

    #[DataProvider('unsupportedStores')]
    public function test_fails_closed_when_session_store_is_unsupported(string $driver, ?string $connection): void
    {
        config([
            'database.connections.session_fixture' => array_replace(config('database.connections.sqlite'), ['database' => ':memory:']),
            'session.driver' => $driver,
            'session.connection' => $connection,
        ]);
        if ($connection !== null) {
            DB::connection($connection)->statement('CREATE TABLE sessions (
                id TEXT PRIMARY KEY, user_id INTEGER, ip_address TEXT, user_agent TEXT, payload TEXT, last_activity INTEGER
            )');
        }

        $this->signIn();
        $target = User::factory()->create(['remember_token' => 'fixture-token']);
        $this->sessionRow($target, 't');

        $this->patchJson($this->path($target->public_id), $this->changeBody(true))
            ->assertServiceUnavailable()->assertHeader('Cache-Control', 'no-store, private');

        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertSame('fixture-token', $target->getRememberToken());
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public static function unsupportedStores(): array
    {
        return [
            ['array', null],
            ['database', 'session_fixture'],
        ];
    }

    public function test_audit_failure_rolls_back_status_token_and_session_deletion(): void
    {
        $this->enableSessionRealtime();
        Queue::fake();
        $this->signIn();
        $target = User::factory()->create(['remember_token' => 'fixture-token']);
        $this->sessionRow($target, 't');
        DB::listen(static function (QueryExecuted $query): void {
            // Fail after the audit INSERT but before commit, without MySQL's implicit DDL commit.
            if (preg_match('/^insert into [`"]audit_log[`"]/i', $query->sql) === 1) {
                throw new RuntimeException('Simulated audit storage failure.');
            }
        });

        $this->patchJson($this->path($target->public_id), $this->changeBody(true))->assertInternalServerError();
        $this->assertFalse($target->refresh()->is_disabled);
        $this->assertSame('fixture-token', $target->getRememberToken());
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseCount('audit_log', 0);
        Queue::assertNothingPushed();
    }

    private function signIn(): User
    {
        $admin = $this->createPortalAdmin();
        $this->actingAs($admin, 'web')->withHeader('X-Expected-Account', $admin->public_id);

        return $admin;
    }

    private function changeBody(bool $disabled, int $statusRevision = 0): array
    {
        return ['is_disabled' => $disabled, 'status_revision' => $statusRevision, 'reason' => 'policy', 'reason_detail' => 'Approved synthetic status change.'];
    }

    private function path(string $id): string
    {
        return "/api/v1/users/{$id}/status";
    }

    private function sessionRow(User $owner, string $id): void
    {
        DB::table('sessions')->insert([
            'id' => str_repeat($id, 40),
            'user_id' => $owner->id,
            'payload' => base64_encode(serialize([])),
            'last_activity' => now()->timestamp,
        ]);
    }
}
