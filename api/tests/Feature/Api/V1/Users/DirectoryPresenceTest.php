<?php

namespace Tests\Feature\Api\V1\Users;

use App\Jobs\Users\BroadcastDirectoryPresenceChanged;
use App\Models\User;
use App\Platform\Realtime\DirectoryPresence;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

final class DirectoryPresenceTest extends TestCase
{
    use RefreshDatabase;

    private const AUTH = '/api/v1/users/presence/broadcast-auth';

    private const RENEW = '/api/v1/auth/presence';

    private const SNAPSHOT = '/api/v1/users/presence';

    public function test_only_authorized_directory_viewers_receive_recent_presence(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Viewer']);
        $other = User::factory()->create(['name' => 'Observed']);
        $never = User::factory()->create(['name' => 'Unobserved']);
        $signal = ['socket_id' => '123.456', 'channel_name' => 'private-directory.presence'];
        $pulse = ['tab_id' => (string) Str::uuid(), 'active' => true];
        $header = ['X-Expected-Account' => $admin->id];

        $this->postJson(self::RENEW, $pulse)->assertUnauthorized();
        $this->actingAs($admin)->postJson(self::RENEW, $pulse, $header)->assertNotFound();
        $this->enablePresence();
        $origin = 'https://localhost';

        $this->actingAs($other)->postJson($origin.self::AUTH, $signal)->assertForbidden();
        $this->postJson($origin.self::RENEW, $pulse, ['X-Expected-Account' => $other->id])->assertForbidden();
        $this->actingAs($admin)->postJson($origin.self::AUTH, $signal, $header)->assertOk()->assertJsonStructure(['auth']);
        $this->postJson($origin.self::AUTH, [...$signal, 'channel_name' => 'private-directory.other'], $header)->assertForbidden();
        $this->postJson($origin.self::RENEW, $pulse, ['X-Expected-Account' => $other->id])->assertConflict();
        $this->assertNull($admin->fresh()->last_seen_at);
        $this->assertNull($other->fresh()->last_seen_at);
        $this->freezeTime();
        $firstSeen = now()->startOfSecond();
        Queue::fake();
        $this->withCredentials()->withCookie(config('session.cookie'), str_repeat('a', 40));

        $this->postJson($origin.self::RENEW, $pulse, $header)->assertNoContent();
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, 1);
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, fn ($job) => $job->dueAt === now()->timestamp && $job->delay === null);
        $this->postJson($origin.self::RENEW, $pulse, $header)->assertNoContent();
        $this->postJson($origin.self::RENEW, $pulse, $header)->assertNoContent();
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, 2);
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, fn ($job) => $job->dueAt > now()->timestamp && $job->dueAt <= now()->timestamp + 10);

        $this->assertEquals($firstSeen, $admin->fresh()->last_seen_at);
        $this->getJson($origin.'/api/v1/users?q=Viewer')->assertOk()
            ->assertJsonPath('data.0.last_seen_at', $firstSeen->toISOString());
        $this->travel(59)->seconds();
        $this->postJson($origin.self::RENEW, [...$pulse, 'active' => false], $header)->assertNoContent();
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, fn ($job) => $job->dueAt === now()->timestamp && $job->delay === null);
        $this->assertEquals($firstSeen, $admin->fresh()->last_seen_at);
        $this->travel(1)->seconds();
        $this->postJson($origin.self::RENEW, [...$pulse, 'active' => false], $header)->assertNoContent();
        $lastSeen = now()->startOfSecond();
        $this->assertEquals($lastSeen, $admin->fresh()->last_seen_at);

        $presence = app(DirectoryPresence::class);
        $presence->renew($other->id, 'session', 'tab-1', false);
        $this->getJson($origin.'/api/v1/users?q=Observed')->assertOk()
            ->assertJsonPath('data.0.presence.state', 'idle')
            ->assertJsonPath('meta.realtime_presence_channel', 'private-directory.presence');
        $presence->renew($other->id, 'session', 'tab-2', true);
        $this->getJson($origin.'/api/v1/users?q=Observed')->assertOk()->assertJsonPath('data.0.presence.state', 'online');
        $this->getJson($origin.'/api/v1/users?q=Unobserved')->assertOk()->assertJsonMissingPath('data.0.presence')->assertJsonPath('data.0.last_seen_at', null);
        $this->assertArrayNotHasKey($never->id, $presence->snapshot([$never->id]));

        $this->travel(91)->seconds();
        $this->getJson($origin.'/api/v1/users?q=Observed')->assertOk()->assertJsonPath('data.0.presence.state', 'offline');
        $this->travel(10)->minutes();
        $this->getJson($origin.'/api/v1/users?q=Observed')->assertOk()->assertJsonMissingPath('data.0.presence');

        $this->getJson($origin.'/api/v1/users?q=Viewer')->assertOk()
            ->assertJsonMissingPath('data.0.presence')
            ->assertJsonPath('data.0.last_seen_at', $lastSeen->toISOString());
        $this->actingAs($other)->getJson($origin.'/api/v1/users?q=Viewer')->assertForbidden();
        $this->actingAs($admin);
        config(['realtime.enabled' => false]);
        $this->postJson($origin.self::RENEW, $pulse, $header)->assertNotFound();
        $this->getJson($origin.'/api/v1/users')->assertOk()->assertJsonMissingPath('meta.realtime_presence_channel');
    }

    public function test_authorized_snapshot_is_bounded_private_ordered_and_does_not_return_identity_fields(): void
    {
        $this->enablePresence();
        $this->freezeTime();
        $viewer = $this->createPortalAdmin();
        $observed = User::factory()->create();
        $unobserved = User::factory()->create();
        $disabled = User::factory()->create(['is_disabled' => true]);
        $url = 'https://localhost'.self::SNAPSHOT;
        $ids = ['ids' => [$unobserved->id, $observed->id, $disabled->id, (string) Str::uuid7()]];
        $snapshot = $url.'?'.http_build_query($ids);
        $header = ['X-Expected-Account' => (string) $viewer->id];

        app(DirectoryPresence::class)->renew($observed->id, 'test session', 'observed tab', true);
        app(DirectoryPresence::class)->recordLastSeen($observed->id, now()->timestamp);
        app(DirectoryPresence::class)->renew($disabled->id, 'test session', 'disabled tab', true);

        $this->getJson($snapshot)->assertUnauthorized();
        $this->actingAs($unobserved)->getJson($snapshot, ['X-Expected-Account' => (string) $unobserved->id])->assertForbidden();
        $this->actingAs($viewer)->getJson($snapshot)->assertConflict();
        $this->getJson($snapshot, $header)->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson([
            'data' => [
                ['id' => $unobserved->id, 'presence' => null, 'last_seen_at' => null],
                ['id' => $observed->id, 'presence' => [
                    'state' => 'online', 'expires_at' => now()->addSeconds(90)->startOfSecond()->toIso8601String(),
                ], 'last_seen_at' => now()->startOfSecond()->toISOString()],
                ['id' => $disabled->id, 'presence' => null, 'last_seen_at' => null],
            ],
        ]);
        foreach ([[], ['ids' => $observed->id], ['ids' => [0]], ['ids' => [(string) Str::uuid()]], ['ids' => [strtoupper($observed->id)]], ['ids' => [$observed->id, $observed->id]], ['ids' => array_map(fn () => (string) Str::uuid7(), range(1, 51))]] as $invalid) {
            $this->getJson($url.'?'.http_build_query($invalid), $header)->assertUnprocessable();
        }

        $this->travel(61)->seconds();
        $this->getJson($snapshot, $header)->assertOk()->assertJsonPath('data.1.presence.state', 'online');
        $this->travel(29)->seconds();
        $this->getJson($snapshot, $header)->assertOk()->assertJsonPath('data.1.presence.state', 'offline');
        $this->travel(9)->minutes();
        $this->getJson($snapshot, $header)->assertOk()->assertJsonPath('data.1.presence', null);

        config(['realtime.enabled' => false]);
        $this->getJson($snapshot, $header)->assertNotFound();
    }

    public function test_an_idle_tab_does_not_override_an_active_tab(): void
    {
        $this->enablePresence();
        $this->freezeTime();
        $viewer = $this->createPortalAdmin();
        $presence = app(DirectoryPresence::class);

        $first = $presence->renew($viewer->id, 'same session', 'first tab', true);
        $this->assertTrue($first['state_changed']);
        $this->assertFalse($presence->renew($viewer->id, 'same session', 'second tab', true)['state_changed']);
        $this->assertFalse($presence->renew($viewer->id, 'same session', 'first tab', false)['state_changed']);
        $this->assertSame('online', $presence->snapshot([$viewer->id])[$viewer->id]['state']);
        $this->assertTrue($presence->renew($viewer->id, 'same session', 'second tab', false)['state_changed']);
        $this->assertSame('idle', $presence->snapshot([$viewer->id])[$viewer->id]['state']);
        $this->assertTrue($presence->renew($viewer->id, 'same session', 'first tab', true)['state_changed']);
    }

    public function test_presence_snapshots_are_rate_limited_independently_of_the_directory(): void
    {
        $this->enablePresence();
        $this->freezeTime();
        $viewer = $this->createPortalAdmin();
        $snapshot = 'https://localhost'.self::SNAPSHOT.'?ids%5B%5D='.$viewer->id;
        $header = ['X-Expected-Account' => (string) $viewer->id];

        $this->actingAs($viewer);
        for ($i = 0; $i < 60; $i++) {
            $this->getJson($snapshot, $header)->assertOk();
        }
        $this->getJson($snapshot, $header)->assertTooManyRequests()->assertHeader('Retry-After', '60');
        $this->getJson('https://localhost/api/v1/users?q=Viewer')->assertOk();
    }

    private function enablePresence(): void
    {
        config([
            'app.url' => 'https://localhost',
            'realtime.enabled' => true,
            'realtime.directory_presence' => true,
            'session.secure' => true,
            'queue.default' => 'database',
            'cache.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => 'test_public_app_key',
            'broadcasting.connections.reverb.secret' => str_repeat('a', 32),
        ]);
    }
}
