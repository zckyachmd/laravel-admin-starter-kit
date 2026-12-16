<?php

namespace Tests\Feature\Api\V1\Account;

use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Models\User;
use App\Platform\Auth\SessionRealtime;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tests\TestCase;

class AccountSessionsTest extends TestCase
{
    use RefreshDatabase;

    private const PATH = '/api/v1/account/sessions';

    private const CURRENT = 'Current000000000000000000000000000000000';

    protected function setUp(): void
    {
        parent::setUp();

        $default = config('database.default');
        config([
            'database.connections.session_fixture' => config('database.connections.'.$default),
            'session.connection' => 'session_fixture',
            'session.table' => 'browser_sessions',
            'session.driver' => 'database',
            'session.lifetime' => 10,
            'session.lottery' => [0, 100],
        ]);

        $schema = Schema::connection('session_fixture');
        $schema->dropIfExists('browser_sessions');
        $schema->create('browser_sessions', function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->foreignId('user_id')->nullable();
            $table->string('ip_address')->nullable();
            $table->text('user_agent')->nullable();
            $table->text('payload');
            $table->integer('last_activity');
        });

        $this->freezeSecond();
    }

    public function test_list_is_private_account_scoped_recent_ordered_and_capped(): void
    {
        $admin = $this->signIn();
        $this->sessionRow($admin, self::CURRENT, 10);
        $first = $this->sessionRow($admin, str_repeat('a', 40), 0, 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/135.0 fixture-agent');
        $this->sessionRow($admin, str_repeat('b', 40), 1, 'fixture-unknown-agent');
        $this->sessionRow($admin, str_repeat('c', 40), 11);
        $this->sessionRow(User::factory()->create(), str_repeat('d', 40), 0);
        $this->sessionRow(null, str_repeat('e', 40), 0);

        for ($index = 0; $index < 50; $index++) {
            $this->sessionRow($admin, sprintf('fixture%033d', $index), 2);
        }

        $response = $this->getJson(self::PATH)->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonCount(50, 'data')
            ->assertExactJsonStructure(['data' => ['*' => ['session_token', 'device_label', 'is_current', 'last_active_at']]])
            ->assertJsonPath('data.0', [
                'session_token' => null,
                'device_label' => null,
                'is_current' => true,
                'last_active_at' => now()->subMinutes(10)->utc()->toIso8601String(),
            ])
            ->assertJsonPath('data.1.device_label', 'Firefox · macOS')
            ->assertJsonPath('data.1.is_current', false)
            ->assertJsonPath('data.1.last_active_at', now()->utc()->toIso8601String())
            ->assertJsonPath('data.2.device_label', null)
            ->assertDontSee(self::CURRENT)->assertDontSee($first)->assertDontSee('fixture-agent')
            ->assertDontSee('fixture-payload')->assertDontSee('192.0.2.1');

        $token = $response->json('data.1.session_token');
        $this->assertIsString($token);
        $this->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertNoContent()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->assertFalse($this->sessions()->where('id', $first)->exists());
        $this->assertTrue($this->sessions()->where('id', self::CURRENT)->exists());
        $this->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertNotFound();
    }

    public function test_realtime_only_signs_the_current_session_and_revocation_targets_the_deleted_session(): void
    {
        Queue::fake();
        $origin = 'https://sessions.example.test';
        $secret = str_repeat('q', 32);
        config([
            'app.url' => $origin,
            'realtime.enabled' => true,
            'session.secure' => true,
            'queue.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => 'test_public_app_key',
            'broadcasting.connections.reverb.secret' => $secret,
        ]);

        $auth = $origin.'/api/v1/auth/session/broadcast-auth';
        $own = 'private-'.SessionRealtime::channel(self::CURRENT);
        $otherId = str_repeat('b', 40);
        $other = 'private-'.SessionRealtime::channel($otherId);
        $body = ['socket_id' => '123.456', 'channel_name' => $own];

        $this->postJson($auth, $body)->assertUnauthorized();
        $admin = $this->signIn();
        $this->sessionRow($admin, self::CURRENT);
        $this->sessionRow($admin, $otherId);
        $this->getJson($origin.'/api/v1/auth/session')->assertOk()
            ->assertJsonPath('data.realtime_session_channel', $own)
            ->assertDontSee(self::CURRENT)->assertDontSee($otherId);
        $this->postJson($auth, $body)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['auth' => 'test_public_app_key:'.hash_hmac('sha256', '123.456:'.$own, $secret)]);
        $this->postJson($auth, [...$body, 'channel_name' => $other])->assertForbidden();
        $this->postJson($auth, [...$body, 'socket_id' => 'invalid'])->assertUnprocessable();
        $this->postJson($auth, $body, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();

        $token = $this->getJson($origin.self::PATH)->assertOk()->json('data.1.session_token');
        $this->postJson($origin.self::PATH.'/revoke', ['session_token' => $token])->assertNoContent();
        $this->assertFalse($this->sessions()->where('id', $otherId)->exists());
        $this->assertTrue($this->sessions()->where('id', self::CURRENT)->exists());
        Queue::assertPushedOn('portal-realtime', BroadcastSessionRevoked::class,
            fn (BroadcastSessionRevoked $job): bool => $job->channel === SessionRealtime::channel($otherId));
        Queue::assertCount(1);
    }

    public function test_failed_realtime_enqueue_does_not_undo_a_committed_revocation_or_log_its_session_id(): void
    {
        $this->enableSessionRealtime();
        Log::spy();
        $admin = $this->signIn();
        $target = str_repeat('t', 40);
        $this->sessionRow($admin, self::CURRENT);
        $this->sessionRow($admin, $target);
        $token = $this->getJson(self::PATH)->assertOk()->json('data.1.session_token');

        Bus::shouldReceive('dispatch')->once()->andReturnUsing(function (BroadcastSessionRevoked $job) use ($target): never {
            $this->assertSame(0, $this->sessions()->getConnection()->transactionLevel());
            $this->assertSame(SessionRealtime::channel($target), $job->channel);
            $this->assertStringNotContainsString($target, serialize($job));
            throw new RuntimeException($target);
        });

        $this->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertNoContent();
        $this->assertFalse($this->sessions()->where('id', $target)->exists());
        Log::shouldHaveReceived('warning')->once()->with('auth.session.revocation_signal_failed', ['failures' => 1]);
    }

    public function test_selector_cannot_be_reused_by_another_account_or_for_a_reassigned_record(): void
    {
        $owner = $this->signIn();
        $target = $this->sessionRow($owner, str_repeat('a', 40));
        $token = $this->getJson(self::PATH)->assertOk()->json('data.0.session_token');
        $other = $this->createPortalAdmin();
        $this->actingAs($other, 'web')->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertNotFound();
        $this->sessions()->where('id', $target)->update(['user_id' => $other->id]);
        $this->actingAs($owner, 'web')->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertNotFound();
        $this->assertTrue($this->sessions()->where('id', $target)->exists());
    }

    public function test_current_expired_and_invalid_selectors_and_throttle(): void
    {
        $admin = $this->signIn();
        $this->sessionRow($admin, self::CURRENT);
        $target = $this->sessionRow($admin, str_repeat('a', 40));
        $token = $this->getJson(self::PATH)->assertOk()->json('data.1.session_token');
        $this->travel(11)->minutes();
        $this->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertNotFound();
        $this->travelBack();

        $this->withCookie(config('session.cookie'), $target);
        $this->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertConflict();
        $this->assertTrue($this->sessions()->where('id', $target)->exists());

        foreach ([$target, substr_replace($token, '!', 0, 1), Crypt::encryptString('different-purpose')] as $invalid) {
            $this->postJson(self::PATH.'/revoke', ['session_token' => $invalid])->assertNotFound()
                ->assertDontSee($invalid)->assertHeader('Cache-Control', 'no-store, private');
        }

        $this->postJson(self::PATH.'/revoke', ['session_token' => $token])->assertTooManyRequests();
    }

    public function test_authorization_and_origin_apply_to_both_routes(): void
    {
        $payload = ['session_token' => 'fixture'];
        $this->getJson(self::PATH)->assertUnauthorized();
        $this->postJson(self::PATH.'/revoke', $payload)->assertUnauthorized();

        foreach ([[], ['is_admin' => true, 'is_disabled' => true]] as $attributes) {
            $this->actingAs(User::factory()->create($attributes), 'web');
            $this->getJson(self::PATH)->assertForbidden();
            $this->postJson(self::PATH.'/revoke', $payload)->assertForbidden();
        }

        $this->signIn();
        foreach (['same-site', 'cross-site'] as $site) {
            $headers = ['Sec-Fetch-Site' => $site];
            $this->getJson(self::PATH, $headers)->assertForbidden();
            $this->postJson(self::PATH.'/revoke', $payload, $headers)->assertForbidden();
        }
    }

    public function test_revocation_requires_the_xsrf_header_even_for_same_origin(): void
    {
        $admin = $this->signIn();
        $target = $this->sessionRow($admin, str_repeat('a', 40));
        $response = $this->getJson(self::PATH)->assertOk();
        $body = ['session_token' => $response->json('data.0.session_token')];
        $xsrf = $response->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $headers = ['Sec-Fetch-Site' => 'same-origin'];
        $this->postJson(self::PATH.'/revoke', $body, $headers)->assertStatus(419);
        $this->postJson(self::PATH.'/revoke', $body, $headers + ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        $this->assertTrue($this->sessions()->where('id', $target)->exists());

        $this->postJson(self::PATH.'/revoke', $body, $headers + ['X-XSRF-TOKEN' => $xsrf])->assertNoContent();
        $this->assertFalse($this->sessions()->where('id', $target)->exists());
    }

    public function test_database_driver_is_required_and_empty_list_is_valid(): void
    {
        $this->signIn();
        $this->getJson(self::PATH)->assertOk()->assertExactJson(['data' => []]);

        config(['session.driver' => 'array']);
        $this->getJson(self::PATH)->assertServiceUnavailable()->assertHeader('Cache-Control', 'no-store, private');
        $this->postJson(self::PATH.'/revoke', ['session_token' => 'fixture'])->assertServiceUnavailable();
    }

    public function test_revoke_validates_only_the_pinned_json_body(): void
    {
        $this->signIn();

        foreach ([[], ['session_token' => ''], ['session_token' => 1], ['session_token' => str_repeat('a', 1025)],
            ['session_token' => 'fixture', 'id' => 'fixture']] as $body) {
            $this->postJson(self::PATH.'/revoke?session_token=fixture', $body)->assertUnprocessable();
        }
    }

    private function signIn(): User
    {
        $admin = $this->createPortalAdmin();
        $this->actingAs($admin, 'web')->withCredentials()->withCookie(config('session.cookie'), self::CURRENT);

        return $admin;
    }

    private function sessionRow(?User $owner, string $id, int $minutesAgo = 0, ?string $agent = null): string
    {
        $this->sessions()->insert([
            'id' => $id,
            'user_id' => $owner?->id,
            'ip_address' => '192.0.2.1',
            'user_agent' => $agent,
            'payload' => base64_encode('fixture-payload'),
            'last_activity' => now()->subMinutes($minutesAgo)->timestamp,
        ]);

        return $id;
    }

    private function sessions(): Builder
    {
        return DB::connection('session_fixture')->table('browser_sessions');
    }
}
