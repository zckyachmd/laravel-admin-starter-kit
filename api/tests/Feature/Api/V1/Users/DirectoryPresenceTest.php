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

    public function test_only_authorized_directory_viewers_receive_recent_presence(): void
    {
        $admin = $this->createPortalAdmin(['name' => 'Viewer']);
        $other = User::factory()->create(['name' => 'Observed']);
        $never = User::factory()->create(['name' => 'Unobserved']);
        $signal = ['socket_id' => '123.456', 'channel_name' => 'private-directory.presence'];
        $pulse = ['tab_id' => (string) Str::uuid(), 'active' => true];
        $header = ['X-Expected-Account' => (string) $admin->id];

        $this->postJson(self::RENEW, $pulse)->assertUnauthorized();
        $this->actingAs($admin)->postJson(self::RENEW, $pulse, $header)->assertNotFound();
        config([
            'app.url' => 'http://localhost',
            'realtime.enabled' => true,
            'realtime.directory_presence' => true,
            'session.secure' => true,
            'queue.default' => 'database',
            'cache.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => 'test_public_app_key',
            'broadcasting.connections.reverb.secret' => str_repeat('a', 32),
        ]);
        // Use an HTTPS request origin to exercise request-aware capability checks.
        config(['app.url' => 'https://localhost']);
        $origin = 'https://localhost';

        $this->actingAs($other)->postJson($origin.self::AUTH, $signal)->assertForbidden();
        $this->postJson($origin.self::RENEW, $pulse, ['X-Expected-Account' => (string) $other->id])->assertForbidden();
        $this->actingAs($admin)->postJson($origin.self::AUTH, $signal, $header)->assertOk()->assertJsonStructure(['auth']);
        $this->postJson($origin.self::AUTH, [...$signal, 'channel_name' => 'private-directory.other'], $header)->assertForbidden();
        $this->postJson($origin.self::RENEW, $pulse, ['X-Expected-Account' => (string) $other->id])->assertConflict();
        $this->assertNull($admin->fresh()->last_seen_at);
        $this->assertNull($other->fresh()->last_seen_at);
        $this->freezeTime();
        $firstSeen = now()->startOfSecond();
        Queue::fake();
        $this->postJson($origin.self::RENEW, $pulse, $header)->assertNoContent();
        $this->postJson($origin.self::RENEW, $pulse, $header)->assertNoContent();
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, 1);
        Queue::assertPushed(BroadcastDirectoryPresenceChanged::class, fn ($job) => $job->dueAt > now()->timestamp && $job->dueAt <= now()->timestamp + 10);

        $this->assertEquals($firstSeen, $admin->fresh()->last_seen_at);
        $this->getJson($origin.'/api/v1/users?q=Viewer')->assertOk()
            ->assertJsonPath('data.0.last_seen_at', $firstSeen->toISOString());
        $this->travel(59)->seconds();
        $this->postJson($origin.self::RENEW, [...$pulse, 'active' => false], $header)->assertNoContent();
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
}
