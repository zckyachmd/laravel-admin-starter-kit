<?php

namespace Tests\Feature\Api\V1\WebPush;

use App\Jobs\Notifications\SendWebPush;
use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\SendNotification;
use App\Platform\WebPush\WebPushConfiguration;
use App\Platform\WebPush\WebPushEndpoint;
use App\Platform\WebPush\WebPushTransport;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Minishlink\WebPush\VAPID;
use Mockery;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class WebPushTest extends TestCase
{
    use RefreshDatabase;

    private const CONFIG = '/api/v1/push/config';

    private const SUBSCRIPTIONS = '/api/v1/push/subscriptions';

    private const PRESENTATION = '/api/v1/notifications/presentation';

    private const ENDPOINT = 'https://fcm.googleapis.com/wp/sample-browser-opaque-token';

    public function test_defaults_are_off_and_only_portal_accounts_can_read_config(): void
    {
        $this->getJson(self::CONFIG)->assertUnauthorized();
        $this->asPushAccount(User::factory()->create())->getJson(self::CONFIG)->assertForbidden();
        $this->asPushAccount($this->createPortalAdmin())->getJson(self::CONFIG)
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => ['enabled' => false, 'public_key' => null, 'registered' => false]]);
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertServiceUnavailable();
        $this->assertDatabaseEmpty('web_push_subscriptions');
    }

    public function test_only_the_owner_can_read_registration_or_remove_their_device(): void
    {
        $keys = $this->enablePush();
        $owner = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $body = $this->subscription();
        $query = self::CONFIG.'?endpoint_hash='.hash('sha256', self::ENDPOINT);

        $this->asPushAccount($owner)->getJson(self::CONFIG)
            ->assertExactJson(['data' => ['enabled' => true, 'public_key' => $keys['publicKey'], 'registered' => false]]);
        $this->postJson(self::SUBSCRIPTIONS, $body + ['user_id' => $other->id])->assertNoContent();
        $this->postJson(self::SUBSCRIPTIONS, $body)->assertNoContent();
        $this->assertDatabaseCount('web_push_subscriptions', 1);
        $this->getJson($query)->assertJsonPath('data.registered', true);
        $this->getJson(self::CONFIG.'?endpoint_hash[]=value')->assertJsonPath('data.registered', false);

        $stored = DB::table('web_push_subscriptions')->sole();
        $this->assertSame($owner->id, (int) $stored->user_id);
        $this->assertNotSame(self::ENDPOINT, $stored->endpoint);
        $this->assertNotSame($body['keys']['p256dh'], $stored->p256dh);
        $this->assertNotSame($body['keys']['auth'], $stored->auth);

        $this->asPushAccount($other)->getJson($query)->assertJsonPath('data.registered', false);
        $this->postJson(self::SUBSCRIPTIONS, $body)->assertConflict();
        $this->deleteJson(self::SUBSCRIPTIONS, ['endpoint' => self::ENDPOINT])->assertNoContent();
        $this->assertDatabaseCount('web_push_subscriptions', 1);

        config(['web-push.enabled' => false]);
        $this->asPushAccount($owner)->deleteJson(self::SUBSCRIPTIONS, ['endpoint' => self::ENDPOINT])->assertNoContent();
        $this->assertDatabaseEmpty('web_push_subscriptions');
    }

    public function test_push_contact_accepts_mailto_and_https_but_not_insecure_or_credential_urls(): void
    {
        $this->enablePush();
        $this->asPushAccount($this->createPortalAdmin());

        foreach (['mailto:push-ops@example.test', 'https://portal.example.test/contact'] as $contact) {
            config(['web-push.subject' => $contact]);
            $this->assertSame($contact, WebPushConfiguration::vapid()['subject'] ?? null);
            $this->getJson(self::CONFIG)->assertOk()->assertJsonPath('data.enabled', true);
        }

        foreach (['mailto:broken', 'http://portal.example.test', 'https://', 'https://user:secret@portal.example.test'] as $contact) {
            config(['web-push.subject' => $contact]);
            $this->assertNull(WebPushConfiguration::vapid());
            $this->getJson(self::CONFIG)->assertOk()->assertJsonPath('data.enabled', false);
        }
    }

    public function test_opt_in_and_opt_out_require_valid_csrf_even_for_same_origin(): void
    {
        $this->enablePush();
        $this->asPushAccount($this->createPortalAdmin());
        // Laravel skips CSRF in the testing environment; restore its real check here.
        $this->app->instance('env', 'local');
        $token = str_repeat('x', 40);
        $this->withSession(['_token' => $token]);
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription(), ['Sec-Fetch-Site' => 'same-origin'])->assertStatus(419);
        $this->deleteJson(self::SUBSCRIPTIONS, ['endpoint' => self::ENDPOINT])->assertStatus(419);
        $header = app('encrypter')->encrypt(CookieValuePrefix::create('XSRF-TOKEN', app('encrypter')->getKey()).$token, false);
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription(), ['X-XSRF-TOKEN' => $header])->assertNoContent();
        $this->deleteJson(self::SUBSCRIPTIONS, ['endpoint' => self::ENDPOINT], ['X-XSRF-TOKEN' => $header])->assertNoContent();
    }

    public function test_only_canonical_browser_push_endpoints_and_valid_keys_are_accepted(): void
    {
        $this->enablePush();
        $this->asPushAccount($this->createPortalAdmin());
        foreach ([
            'http://fcm.googleapis.com/wp/token',
            'https://fcm.googleapis.com:443/wp/token',
            'https://fcm.googleapis.com.attacker.invalid/wp/token',
            'https://fcm.googleapis.com@localhost/wp/token',
            'https://127.0.0.1/wp/token',
            'https://[::1]/wp/token',
            'https://fcm.googleapis.com/wp/token?redirect=1',
            'https://updates.push.services.mozilla.com/wpush/v2/../target',
            'https://web.push.apple.com/percent%2ftoken',
        ] as $endpoint) {
            $this->postJson(self::SUBSCRIPTIONS, $this->subscription($endpoint))->assertUnprocessable();
        }
        $this->assertTrue(WebPushEndpoint::allowed('https://fcm.googleapis.com/fcm/send/valid-token'));
        $this->assertTrue(WebPushEndpoint::allowed('https://updates.push.services.mozilla.com/wpush/v2/valid-token'));
        $this->assertTrue(WebPushEndpoint::allowed('https://web.push.apple.com/valid-token'));
        $this->postJson(self::SUBSCRIPTIONS, array_replace($this->subscription(), ['keys' => ['p256dh' => 'invalid', 'auth' => 'invalid']]))
            ->assertUnprocessable();
        $this->assertDatabaseEmpty('web_push_subscriptions');
    }

    public function test_push_handover_commits_and_rolls_back_with_the_inbox_batch(): void
    {
        $recipient = $this->createPortalAdmin();
        $type = NotificationType::AccessRequestSubmitted;
        $audience = NotificationAudience::user($recipient->id);
        $sender = app(SendNotification::class);

        $this->writeInbox($sender->send($type, $audience), $type, $audience);
        $this->assertDatabaseMissing('jobs', ['queue' => SendWebPush::QUEUE]);

        $this->enablePush();
        $this->writeInbox($sender->send($type, $audience, webPush: false), $type, $audience, webPush: false);
        $this->assertDatabaseMissing('jobs', ['queue' => SendWebPush::QUEUE]);

        $dispatch = $sender->send($type, $audience);
        $this->freezeTime();
        DB::beginTransaction();
        try {
            $this->writeInbox($dispatch, $type, $audience);
            $this->assertSame(3, $recipient->notifications()->count());
            $this->assertDatabaseHas('jobs', ['queue' => SendWebPush::QUEUE, 'available_at' => now()->timestamp + 4]);
        } finally {
            DB::rollBack();
        }

        $this->assertSame(2, $recipient->notifications()->count());
        $this->assertDatabaseMissing('jobs', ['queue' => SendWebPush::QUEUE]);
        $this->assertDatabaseHas('notification_dispatches', ['id' => $dispatch]);

        $this->writeInbox($dispatch, $type, $audience);
        $this->writeInbox($dispatch, $type, $audience);
        $this->assertSame(3, $recipient->notifications()->count());
        $this->assertSame(1, DB::table('jobs')->where('queue', SendWebPush::QUEUE)->count());
    }

    public function test_three_spaced_inbox_events_each_deliver_one_push_to_the_registered_device(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();

        $delivered = [];
        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->times(3)->andReturnUsing(function (WebPushSubscription $subscription, string $payload) use ($admin, &$delivered): int {
            $this->assertSame((int) $admin->id, $subscription->user_id);
            $this->assertSame(self::ENDPOINT, $subscription->endpoint);
            $this->assertSame([
                'title' => 'New access request',
                'body' => 'Open the Portal to review.',
                'url' => '/access-requests',
            ], json_decode($payload, true, flags: JSON_THROW_ON_ERROR));
            $delivered[] = now()->timestamp;

            return 201;
        });

        $start = now()->startOfSecond();
        foreach ([0, 20, 40] as $index => $offset) {
            $sentAt = $start->copy()->addSeconds($offset);
            $this->travelTo($sentAt);
            $type = NotificationType::AccessRequestSubmitted;
            $audience = NotificationAudience::user($admin->id);
            $this->writeInbox(app(SendNotification::class)->send($type, $audience), $type, $audience);

            $entry = DB::table('jobs')->where('queue', SendWebPush::QUEUE)->where('available_at', $sentAt->timestamp + 4)->sole();
            $job = unserialize(json_decode($entry->payload, true, flags: JSON_THROW_ON_ERROR)['data']['command']);
            $this->assertInstanceOf(SendWebPush::class, $job);
            $this->assertSame($sentAt->timestamp, $job->queuedAt);
            $this->app->call([$job, 'handle']);
            $this->assertCount($index + 1, $delivered);
        }

        $this->assertSame([$start->timestamp, $start->timestamp + 20, $start->timestamp + 40], $delivered);
    }

    public function test_worker_checks_the_current_account_opt_out_without_removing_the_subscription(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $job = new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted);

        $preferences = ['locale' => 'en', 'theme' => 'system'];
        $this->putJson('/api/v1/account/preferences', $preferences + ['web_push_enabled' => false], ['X-Expected-Account' => (string) $admin->id])
            ->assertOk();
        $transport = $this->mock(WebPushTransport::class);
        $calls = 0;
        $transport->shouldReceive('send')->andReturnUsing(function () use (&$calls): int {
            $calls++;

            return 201;
        });
        $job->handle($transport);
        $this->assertSame(0, $calls);
        $this->assertDatabaseCount('web_push_subscriptions', 1);
        $this->getJson('/api/v1/notifications')->assertOk();

        $this->putJson('/api/v1/account/preferences', $preferences + ['web_push_enabled' => true], ['X-Expected-Account' => (string) $admin->id])
            ->assertOk();
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
        $this->assertSame(1, $calls);
    }

    public function test_worker_redacts_payload_and_removes_expired_provider_subscriptions(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $other = $this->createPortalAdmin();
        $this->asPushAccount($other)->postJson(self::SUBSCRIPTIONS, $this->subscription('https://fcm.googleapis.com/wp/other-token'))->assertNoContent();
        config(['portal.prefix' => 'workspace']);

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->once()->withArgs(function (WebPushSubscription $subscription, string $payload) use ($admin): bool {
            $this->assertSame((int) $admin->id, $subscription->user_id);
            $this->assertSame(self::ENDPOINT, $subscription->endpoint);
            $this->assertSame([
                'title' => 'New access request',
                'body' => 'Open the Portal to review.',
                'url' => '/workspace/access-requests',
            ], json_decode($payload, true, flags: JSON_THROW_ON_ERROR));

            return true;
        })->andReturn(410);
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);

        $this->assertDatabaseMissing('web_push_subscriptions', ['user_id' => $admin->id]);
        $this->assertDatabaseHas('web_push_subscriptions', ['user_id' => $other->id]);
    }

    public function test_scoped_worker_rechecks_team_membership_and_sends_generic_opt_in_only(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();

        $teamId = (int) DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'private-team', 'name' => 'Private Team']);
        $role = Role::create(['team_id' => $teamId, 'name' => 'reviewer', 'guard_name' => 'web']);
        $role->givePermissionTo(PermissionCatalog::ACCESS, PermissionCatalog::CHANGE_MEMBER_STATUS);
        DB::table('team_memberships')->insert(['team_id' => $teamId, 'user_id' => $admin->id]);
        DB::table('model_has_roles')->insert([
            'team_id' => $teamId, 'role_id' => $role->id, 'model_type' => $admin->getMorphClass(), 'model_id' => $admin->id,
        ]);
        $job = new SendWebPush($this->makeNotification($admin, $teamId), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted, $teamId);
        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->once()->withArgs(function (WebPushSubscription $subscription, string $payload) use ($admin): bool {
            $this->assertSame($admin->id, $subscription->user_id);
            $this->assertSame([
                'title' => 'New notification',
                'body' => 'Open the Portal to view.',
                'url' => '/dashboard',
            ], json_decode($payload, true, flags: JSON_THROW_ON_ERROR));

            return true;
        })->andReturn(201);

        $preferences = ['theme' => 'system', 'locale' => 'en'];
        $this->putJson('/api/v1/account/preferences', $preferences + ['web_push_enabled' => false], ['X-Expected-Account' => (string) $admin->id])->assertOk();
        $job->handle($transport);
        $this->putJson('/api/v1/account/preferences', $preferences + ['web_push_enabled' => true], ['X-Expected-Account' => (string) $admin->id])->assertOk();
        $job->handle($transport);
        DB::table('team_memberships')->where('team_id', $teamId)->where('user_id', $admin->id)->delete();
        $job->handle($transport);
        $this->assertDatabaseCount('web_push_subscriptions', 1);
    }

    public function test_worker_logs_only_bounded_outcome_counts_and_duration(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        foreach (range(1, 6) as $index) {
            $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription(self::ENDPOINT.'-'.$index))->assertNoContent();
        }

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->times(5)->andReturn(201, 410, 403, 429, null);
        $transport->shouldReceive('send')->once()->andThrow(new \RuntimeException('secret-endpoint-and-token'));

        Log::shouldReceive('warning')->once()->with('portal.web_push.delivery', Mockery::on(function (array $context): bool {
            $this->assertIsInt($context['duration_ms']);
            $this->assertGreaterThanOrEqual(0, $context['duration_ms']);
            unset($context['duration_ms']);
            $this->assertSame([
                'accepted' => 1,
                'expired' => 1,
                'provider_rejected' => 1,
                'provider_transient' => 1,
                'transport_unavailable' => 2,
            ], $context);

            return true;
        }));
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
    }

    public function test_worker_skips_outdated_rotated_disabled_and_unauthorized_devices(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldNotReceive('send');
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->subMinutes(6)->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);

        $original = config('web-push');
        $this->enablePush(); // A new VAPID pair must not use old registrations.
        $this->getJson(self::CONFIG.'?endpoint_hash='.hash('sha256', self::ENDPOINT))->assertJsonPath('data.registered', false);
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
        config(['web-push' => $original, 'queue.default' => 'sync']);
        $this->assertNull(WebPushConfiguration::vapid());
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);

        config(['queue.default' => 'database']);
        Role::query()->where('name', 'super-admin')->sole()->revokePermissionTo(PermissionCatalog::CHANGE_MEMBER_STATUS);
        (new SendWebPush($this->makeNotification($admin), $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
        $this->assertDatabaseCount('web_push_subscriptions', 1);
    }

    public function test_foreground_suppresses_only_its_subscription_and_the_same_target_cannot_claim_twice(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $other = User::factory()->create();
        $otherEndpoint = self::ENDPOINT.'-other-device';
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription($otherEndpoint))->assertNoContent();
        $foreground = $this->makeNotification($admin);
        $foreign = $this->makeNotification($other);
        $team = $this->makeNotification($admin, (int) DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'other-scope', 'name' => 'Other scope']));
        $stale = $this->makeNotification($admin);
        DB::table('notifications')->where('id', $stale)->update(['created_at' => now()->subMinutes(2)]);
        $read = $this->makeNotification($admin);
        DB::table('notifications')->where('id', $read)->update(['read_at' => now()]);

        $installation = ['installation_id' => (string) Str::uuid(), 'endpoint_hash' => hash('sha256', self::ENDPOINT)];
        $receipt = $this->postJson(self::PRESENTATION, $installation + ['notification_ids' => [$foreground, $foreign, $team, $stale, $read]])
            ->assertOk()->assertJsonPath('data', [$foreground])->json('receipt');
        $this->postJson(self::PRESENTATION, $installation + ['notification_ids' => [$foreground], 'receipt' => str_repeat('0', 64)])
            ->assertOk()->assertExactJson(['data' => []]);
        $this->postJson(self::PRESENTATION, $installation + ['notification_ids' => [$foreground], 'receipt' => $receipt])
            ->assertOk()->assertExactJson(['data' => [$foreground]]);
        $this->postJson(self::PRESENTATION, ['installation_id' => (string) Str::uuid()] + $installation + ['notification_ids' => [$foreground]])
            ->assertOk()->assertExactJson(['data' => []]);
        $this->assertDatabaseHas('notifications', ['id' => $foreground, 'read_at' => null]);
        $this->assertDatabaseCount('notification_alert_deliveries', 1);

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->once()->withArgs(
            fn (WebPushSubscription $subscription): bool => $subscription->endpoint === $otherEndpoint,
        )->andReturn(201);
        $job = new SendWebPush($foreground, $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted);
        $job->handle($transport);
        $job->handle($transport);
        $this->postJson(self::PRESENTATION, [
            'notification_ids' => [$foreground], 'installation_id' => (string) Str::uuid(), 'endpoint_hash' => hash('sha256', $otherEndpoint),
        ])
            ->assertOk()->assertExactJson(['data' => []]);
        $this->assertDatabaseHas('notification_alert_deliveries', ['notification_id' => $foreground, 'channel' => 'push']);
        $this->assertDatabaseHas('notification_alert_deliveries', ['notification_id' => $foreground, 'channel' => 'foreground']);
        $this->assertDatabaseCount('notification_alert_deliveries', 2);
        $this->assertDatabaseHas('notifications', ['id' => $foreground, 'read_at' => null]);
    }

    public function test_each_background_device_receives_one_push_even_if_an_installation_without_a_subscription_is_active(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $otherEndpoint = self::ENDPOINT.'-other-device';
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription($otherEndpoint))->assertNoContent();
        $other = $this->createPortalAdmin();
        $foreignEndpoint = self::ENDPOINT.'-other-account';
        $this->asPushAccount($other)->postJson(self::SUBSCRIPTIONS, $this->subscription($foreignEndpoint))->assertNoContent();
        $this->asPushAccount($admin);
        $id = $this->makeNotification($admin);
        $withId = ['notification_ids' => [$id]];
        $installation = $withId + ['installation_id' => (string) Str::uuid()];

        $this->postJson(self::PRESENTATION, $withId)->assertUnprocessable()->assertJsonValidationErrors('installation_id');
        $this->postJson(self::PRESENTATION, $installation + ['endpoint_hash' => str_repeat('A', 64)])
            ->assertUnprocessable()->assertJsonValidationErrors('endpoint_hash');
        $this->postJson(self::PRESENTATION, $installation + ['endpoint_hash' => hash('sha256', $foreignEndpoint)])
            ->assertOk()->assertJsonPath('data', [$id])->assertJsonStructure(['receipt']);
        $this->postJson(self::PRESENTATION, $installation + ['endpoint_hash' => null])->assertOk()->assertExactJson(['data' => []]);
        $this->postJson(self::PRESENTATION, $withId + ['installation_id' => (string) Str::uuid()])
            ->assertOk()->assertJsonPath('data', [$id])->assertJsonStructure(['receipt']);

        $delivered = [];
        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->twice()->andReturnUsing(function (WebPushSubscription $subscription) use (&$delivered): int {
            $delivered[] = $subscription->endpoint;

            return 201;
        });
        $job = new SendWebPush($id, $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted);
        $job->handle($transport);
        $job->handle($transport);
        $this->assertEqualsCanonicalizing([self::ENDPOINT, $otherEndpoint], $delivered);
        $this->assertDatabaseCount('notification_alert_deliveries', 4);
        $this->assertDatabaseHas('notifications', ['id' => $id, 'read_at' => null]);
    }

    public function test_unacknowledged_foreground_reservation_defers_only_its_device_and_never_retries_provider_delivery(): void
    {
        Queue::fake();
        $this->freezeTime();
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $otherEndpoint = self::ENDPOINT.'-other-device';
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription($otherEndpoint))->assertNoContent();
        $id = $this->makeNotification($admin);
        $installation = ['installation_id' => (string) Str::uuid(), 'endpoint_hash' => hash('sha256', self::ENDPOINT),
            'notification_ids' => [$id]];
        $receipt = $this->postJson(self::PRESENTATION, $installation)->assertOk()->assertJsonPath('data', [$id])->json('receipt');

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->once()->withArgs(fn (WebPushSubscription $subscription): bool => $subscription->endpoint === $otherEndpoint)->andReturn(201);
        $transport->shouldReceive('send')->once()->withArgs(fn (WebPushSubscription $subscription): bool => $subscription->endpoint === self::ENDPOINT)->andReturn(201);
        (new SendWebPush($id, $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
        $retry = Queue::pushed(SendWebPush::class)->sole();
        $this->assertDatabaseHas('notification_alert_deliveries', ['notification_id' => $id, 'channel' => 'reserved']);

        $this->travel(5)->seconds();
        $this->postJson(self::PRESENTATION, $installation + ['receipt' => $receipt])->assertOk()->assertExactJson(['data' => []]);
        $retry->handle($transport);
        $retry->handle($transport);
        Queue::assertPushedTimes(SendWebPush::class, 1);
        $this->assertDatabaseMissing('notification_alert_deliveries', ['notification_id' => $id, 'channel' => 'reserved']);
        $this->assertDatabaseCount('notification_alert_deliveries', 2);
    }

    public function test_preference_opt_out_before_fallback_skips_delivery_without_disabling_foreground(): void
    {
        Queue::fake();
        $this->freezeTime();
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $id = $this->makeNotification($admin);
        $installation = ['installation_id' => (string) Str::uuid(), 'endpoint_hash' => hash('sha256', self::ENDPOINT)];
        $this->postJson(self::PRESENTATION, $installation + ['notification_ids' => [$id]])->assertOk()->assertJsonPath('data', [$id]);

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldNotReceive('send');
        (new SendWebPush($id, $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
        $retry = Queue::pushed(SendWebPush::class)->sole();
        $this->putJson('/api/v1/account/preferences', ['theme' => 'system', 'locale' => 'en', 'web_push_enabled' => false], ['X-Expected-Account' => (string) $admin->id])->assertOk();
        $this->travel(5)->seconds();
        $retry->handle($transport);

        $another = $this->makeNotification($admin);
        $changed = $this->postJson(self::PRESENTATION, ['notification_ids' => [$another]] + $installation)
            ->assertOk()->assertJsonPath('data', [$another])->json('receipt');
        $this->postJson(self::PRESENTATION, ['notification_ids' => [$another], 'receipt' => $changed] + $installation)
            ->assertOk()->assertExactJson(['data' => [$another]]);
        $this->assertDatabaseHas('notification_alert_deliveries', ['notification_id' => $another, 'channel' => 'foreground']);
    }

    public function test_push_rechecks_registration_when_a_second_device_unsubscribes_during_delivery(): void
    {
        $this->enablePush();
        $admin = $this->createPortalAdmin();
        $this->asPushAccount($admin)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription(self::ENDPOINT.'-other'))->assertNoContent();
        $id = $this->makeNotification($admin);

        $transport = $this->mock(WebPushTransport::class);
        $transport->shouldReceive('send')->once()->andReturnUsing(function (WebPushSubscription $subscription): int {
            WebPushSubscription::query()->where('id', '!=', $subscription->id)->delete();

            return 201;
        });
        (new SendWebPush($id, $admin->id, now()->timestamp, NotificationType::AccessRequestSubmitted))->handle($transport);
        $this->assertDatabaseCount('notification_alert_deliveries', 1);
        $this->assertDatabaseCount('web_push_subscriptions', 1);
    }

    private function makeNotification(User $account, ?int $teamId = null): string
    {
        $id = (string) Str::uuid7();
        $account->notifications()->create([
            'id' => $id,
            'type' => NotificationType::AccessRequestSubmitted->value,
            'team_id' => $teamId,
            'data' => [],
        ]);

        return $id;
    }

    /** @return array{publicKey: string, privateKey: string} */
    private function asPushAccount(User $account): self
    {
        return $this->actingAs($account)->withHeader('X-Expected-Account', (string) $account->id);
    }

    public function test_subscription_writes_require_the_initiating_account(): void
    {
        $this->enablePush();
        $account = $this->createPortalAdmin();
        $other = $this->createPortalAdmin();
        $this->actingAs($account);
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertConflict();
        $this->postJson(self::SUBSCRIPTIONS, $this->subscription(), ['X-Expected-Account' => (string) $other->id])->assertConflict();
        $this->assertDatabaseEmpty('web_push_subscriptions');

        $this->asPushAccount($account)->postJson(self::SUBSCRIPTIONS, $this->subscription())->assertNoContent();
        $this->deleteJson(self::SUBSCRIPTIONS, ['endpoint' => self::ENDPOINT], ['X-Expected-Account' => (string) $other->id])->assertConflict();
        $this->assertDatabaseCount('web_push_subscriptions', 1);
        $this->deleteJson(self::SUBSCRIPTIONS, ['endpoint' => self::ENDPOINT])->assertNoContent();
        $this->assertDatabaseEmpty('web_push_subscriptions');
    }

    private function writeInbox(string $dispatch, NotificationType $type, NotificationAudience $audience, bool $webPush = true): void
    {
        $this->app->call([new WriteNotificationInbox($dispatch, $type, $audience, $webPush), 'handle']);
    }

    private function enablePush(): array
    {
        $keys = VAPID::createVapidKeys();
        config([
            'queue.default' => 'database',
            'web-push.enabled' => true,
            'web-push.subject' => 'mailto:push-fixture@example.test',
            'web-push.public_key' => $keys['publicKey'],
            'web-push.private_key' => $keys['privateKey'],
        ]);

        return $keys;
    }

    private function subscription(string $endpoint = self::ENDPOINT): array
    {
        return [
            'endpoint' => $endpoint,
            'expirationTime' => null,
            'keys' => [
                'p256dh' => VAPID::createVapidKeys()['publicKey'],
                'auth' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '='),
            ],
        ];
    }
}
