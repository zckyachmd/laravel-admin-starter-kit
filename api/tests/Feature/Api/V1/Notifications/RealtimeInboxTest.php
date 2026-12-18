<?php

namespace Tests\Feature\Api\V1\Notifications;

use App\Events\NotificationCreated;
use App\Jobs\Notifications\BroadcastInboxChanged;
use App\Models\User;
use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use Tests\TestCase;

final class RealtimeInboxTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'https://portal.example.test:19415';

    private const AUTH = self::ORIGIN.'/api/v1/notifications/broadcast-auth';

    private const KEY = 'test_public_app_key';

    private const SECRET = 'synthetic-test-secret-with-enough-length';

    public function test_capability_is_off_by_default_and_only_exposes_public_values_at_the_canonical_origin(): void
    {
        $this->getJson(self::ORIGIN.'/api/v1/auth/capabilities')->assertJsonMissingPath('data.realtime');

        $this->enableRealtime();
        $this->getJson(self::ORIGIN.'/api/v1/auth/capabilities')
            ->assertJsonPath('data.realtime', ['key' => self::KEY, 'path' => '/realtime'])
            ->assertJsonMissingPath('data.inbox_realtime')
            ->assertDontSee(self::SECRET)
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->getJson('https://portal.example.test/api/v1/auth/capabilities')->assertJsonMissingPath('data.realtime');
        config(['app.url' => self::ORIGIN.'/']);
        $this->getJson(self::ORIGIN.'/api/v1/auth/capabilities')->assertJsonMissingPath('data.realtime');
        config(['app.url' => self::ORIGIN, 'queue.default' => 'sync']);
        $this->getJson(self::ORIGIN.'/api/v1/auth/capabilities')->assertJsonMissingPath('data.realtime');
    }

    public function test_plain_http_realtime_requires_the_exact_local_loopback_origin(): void
    {
        $this->enableRealtime();
        $path = '/api/v1/auth/capabilities';
        $origin = 'http://127.0.0.1:19014';
        config(['app.url' => $origin, 'session.secure' => false]);

        $this->getJson($origin.$path)->assertJsonMissingPath('data.realtime');
        $this->app->instance('env', 'local');
        $this->getJson($origin.$path)->assertJsonPath('data.realtime.path', '/realtime');
        $this->getJson('http://localhost:19014'.$path)->assertJsonMissingPath('data.realtime');
        $this->getJson('http://127.0.0.1:19015'.$path)->assertJsonMissingPath('data.realtime');

        $lan = 'http://portal.example.test:19014';
        config(['app.url' => $lan]);
        $this->getJson($lan.$path)->assertJsonMissingPath('data.realtime');
    }

    public function test_canonical_origin_accepts_forwarded_https_only_from_a_pinned_proxy(): void
    {
        $this->enableRealtime();
        config([
            'realtime.proxy_ip' => '172.20.0.7',
        ]);

        $http = 'http://portal.example.test:19415/api/v1/auth/capabilities';
        $header = ['X-Forwarded-Proto' => 'https'];
        $this->getJson($http, $header)->assertJsonMissingPath('data.realtime');
        $this->withServerVariables(['REMOTE_ADDR' => '172.20.0.7']);
        $this->getJson($http, ['X-Forwarded-Proto' => 'https, http'])->assertJsonMissingPath('data.realtime');
        $this->getJson($http, $header)->assertJsonPath('data.realtime.path', '/realtime');
        config(['session.secure' => false]);
        $this->getJson($http, $header)->assertJsonMissingPath('data.realtime');
    }

    public function test_broadcast_auth_signs_only_the_session_owners_channel_and_requires_csrf(): void
    {
        $this->enableRealtime();
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $member = User::factory()->create();
        $channel = 'private-portal.inbox.'.$owner->public_id;
        $body = ['socket_id' => '123.456', 'channel_name' => $channel];

        $this->postJson(self::AUTH, $body)->assertUnauthorized();
        $this->actingAs($member)->postJson(self::AUTH, $body)->assertForbidden();
        $this->actingAs($other)->postJson(self::AUTH, $body)->assertForbidden();

        $this->actingAs($owner)->postJson(self::AUTH, [...$body, 'socket_id' => 'invalid'])->assertUnprocessable();
        $this->app->instance('env', 'local');
        $token = str_repeat('x', 40);
        $this->withSession(['_token' => $token]);
        $this->postJson(self::AUTH, $body)->assertStatus(419);

        $encrypter = app('encrypter');
        $headers = ['X-XSRF-TOKEN' => $encrypter->encrypt(CookieValuePrefix::create('XSRF-TOKEN', $encrypter->getKey()).$token, false)];
        $this->postJson(self::AUTH, $body, $headers)
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['auth' => self::KEY.':'.hash_hmac('sha256', '123.456:'.$channel, self::SECRET)]);
        $this->postJson(self::AUTH, $body, $headers + ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
        $this->postJson('https://portal.example.test/api/v1/notifications/broadcast-auth', $body, $headers)->assertServiceUnavailable();
    }

    public function test_realtime_queues_only_after_commit_and_does_not_depend_on_web_push(): void
    {
        Queue::fake();
        $recipient = $this->createPortalAdmin();
        $this->enableRealtime();

        try {
            DB::transaction(function () use ($recipient): void {
                NotificationCreated::dispatch('fixture', $recipient->id, 'portal_access_request_submitted');
                Queue::assertNothingPushed();
                throw new RuntimeException('rollback fixture');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('rollback fixture', $exception->getMessage());
        }
        Queue::assertNothingPushed();

        DB::transaction(function () use ($recipient): void {
            NotificationCreated::dispatch('fixture', $recipient->id, 'portal_access_request_submitted');
            Queue::assertNothingPushed();
        });
        Queue::assertPushedOn('portal-realtime', BroadcastInboxChanged::class,
            fn (BroadcastInboxChanged $job): bool => $job->recipientId === $recipient->id);
        Queue::assertCount(1);
    }

    public function test_worker_rechecks_permission_and_emits_an_empty_signal_to_only_one_channel(): void
    {
        $this->enableRealtime();
        $recipient = $this->createPortalAdmin();
        $disabled = $this->createPortalAdmin(['is_disabled' => true]);
        $broadcast = $this->mock(BroadcastManager::class);
        $connection = $this->mock(PusherBroadcaster::class);
        $broadcast->shouldReceive('connection')->once()->with('reverb')->andReturn($connection);
        $connection->shouldReceive('broadcast')->once()->withArgs(
            fn (array $channels, string $event, array $payload = []): bool => count($channels) === 1
                && $channels[0] instanceof PrivateChannel && $channels[0]->name === 'private-portal.inbox.'.$recipient->public_id
                && $event === 'inbox.changed' && $payload === [],
        );

        (new BroadcastInboxChanged($recipient->id, now()->timestamp))->handle($broadcast);
        (new BroadcastInboxChanged($disabled->id, now()->timestamp))->handle($broadcast);
        (new BroadcastInboxChanged($recipient->id, now()->timestamp - 61))->handle($broadcast);
    }

    private function enableRealtime(): void
    {
        config([
            'app.url' => self::ORIGIN,
            'realtime.enabled' => true,
            'session.secure' => true,
            'queue.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => self::KEY,
            'broadcasting.connections.reverb.secret' => self::SECRET,
        ]);
    }
}
