<?php

namespace Tests\Feature\Integration;

use App\Events\NotificationCreated;
use App\Http\Controllers\Api\V1\Notifications\AuthorizeInboxBroadcast;
use App\Http\Controllers\Api\V1\Notifications\NotificationsController;
use App\Http\Middleware\ResolveTeamContext;
use App\Jobs\Notifications\BroadcastInboxChanged;
use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\SendNotification;
use DomainException;
use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class TeamNotificationIsolationTest extends TestCase
{
    use FreshPermissionSchema;

    private const ORIGIN = 'https://portal.example.test';

    private const KEY = 'test_public_app_key';

    private const SECRET = 'synthetic-test-secret-with-enough-length';

    public function test_instance_and_team_inboxes_keep_counts_and_mark_read_separate(): void
    {
        [$reviewer, $other, $design, $support, $designRole] = $this->prepareTeams();
        $sender = app(SendNotification::class);
        $type = NotificationType::AccessRequestSubmitted;
        Event::fake([NotificationCreated::class]);

        $sender->send($type, NotificationAudience::global());
        $this->process();
        $dispatch = $sender->send($type, NotificationAudience::role($designRole, $design), initiator: $reviewer);
        $this->process();
        $sender->send($type, NotificationAudience::user($reviewer->id, $support), initiator: $reviewer);
        $this->process();

        $this->assertDatabaseCount('notifications', 3);
        $this->assertDatabaseMissing('notifications', ['notifiable_id' => $other->id, 'team_id' => $design]);
        Event::assertDispatched(NotificationCreated::class, fn (NotificationCreated $e) => $e->teamId === $design && $e->recipientId === $reviewer->id);
        app()->call([new WriteNotificationInbox($dispatch, $type, NotificationAudience::role($designRole, $design), true), 'handle']);
        $this->assertDatabaseCount('notifications', 3);

        $this->actingAs($reviewer);
        $designUri = "/api/v1/teams/$design/notifications";
        $supportUri = "/api/v1/teams/$support/notifications";
        $designId = DB::table('notifications')->where('team_id', $design)->value('id');
        $supportId = DB::table('notifications')->where('team_id', $support)->value('id');
        $this->getJson($designUri)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $designId)->assertJsonPath('meta.unread_count', 1);
        $installation = ['installation_id' => (string) Str::uuid()];
        $receipt = $this->postJson("$designUri/presentation", $installation + ['notification_ids' => [$supportId, $designId]])
            ->assertOk()->assertJsonPath('data', [$designId])->assertJsonStructure(['receipt'])->json('receipt');
        $confirmation = $installation + ['notification_ids' => [$designId], 'receipt' => $receipt];
        $this->postJson("$supportUri/presentation", $confirmation)->assertOk()->assertExactJson(['data' => []]);
        $this->postJson("$designUri/presentation", $confirmation)->assertOk()->assertExactJson(['data' => [$designId]]);
        $this->postJson("$designUri/presentation", $installation + ['notification_ids' => [$designId]])
            ->assertOk()->assertExactJson(['data' => []]);
        $this->postJson('/api/v1/notifications/presentation', $installation + ['notification_ids' => [$supportId]])
            ->assertOk()->assertExactJson(['data' => []]);
        $this->patchJson("$designUri/$supportId/read")->assertNotFound();
        $this->patchJson("/api/v1/notifications/$designId/read")->assertNotFound();
        $this->patchJson("$designUri/$designId/read")->assertOk();
        $this->getJson($designUri)->assertJsonPath('meta.unread_count', 0);
        $this->getJson($supportUri)->assertJsonPath('meta.unread_count', 1);
        $this->getJson('/api/v1/notifications')->assertJsonCount(1, 'data')->assertJsonPath('meta.unread_count', 1);
        $this->actingAs($other)->getJson($designUri)->assertForbidden();
    }

    public function test_sender_and_recipient_revocation_are_rechecked_at_delivery(): void
    {
        [$reviewer, $other, $design, $support] = $this->prepareTeams();
        $sender = app(SendNotification::class);
        $type = NotificationType::AccessRequestSubmitted;

        try {
            $sender->send($type, NotificationAudience::team($design), initiator: $other);
            $this->fail('An unauthorized team sender must be denied.');
        } catch (DomainException) {
            $this->assertDatabaseEmpty('notification_dispatches');
        }
        $sender->send($type, NotificationAudience::team($design), initiator: $reviewer);
        $this->removeMembership($reviewer, $design);
        $this->process();
        $this->assertDatabaseEmpty('notifications');
        $this->assertDatabaseEmpty('notification_dispatches');

        $recipient = User::factory()->create();
        $this->enroll($recipient, $support, Role::query()->where('name', 'reviewer')->where('team_id', $support)->firstOrFail());
        $sender->send($type, NotificationAudience::user($recipient->id, $support), initiator: $reviewer);
        $this->removeMembership($recipient, $support);
        $this->process();
        $this->assertDatabaseEmpty('notifications');
    }

    public function test_realtime_only_authenticates_current_team_and_revokes_queued_signals(): void
    {
        [$reviewer, $other, $design, $support] = $this->prepareTeams();
        config([
            'app.url' => self::ORIGIN,
            'realtime.enabled' => true,
            'session.secure' => true,
            'queue.default' => 'database',
            'broadcasting.connections.reverb.app_id' => 'fixture',
            'broadcasting.connections.reverb.key' => self::KEY,
            'broadcasting.connections.reverb.secret' => self::SECRET,
        ]);
        $this->actingAs($reviewer);
        $channel = "private-portal.inbox.{$reviewer->id}.team.$design";
        $uri = self::ORIGIN."/api/v1/teams/$design/notifications/broadcast-auth";
        $body = ['socket_id' => '123.456', 'channel_name' => $channel];
        $this->postJson($uri, $body)->assertOk()
            ->assertExactJson(['auth' => self::KEY.':'.hash_hmac('sha256', '123.456:'.$channel, self::SECRET)]);
        $this->postJson($uri, [...$body, 'channel_name' => "private-portal.inbox.{$other->id}.team.$design"])->assertForbidden();
        $this->postJson($uri, [...$body, 'channel_name' => "private-portal.inbox.{$reviewer->id}.team.$support"])->assertForbidden();

        $broadcast = $this->mock(BroadcastManager::class);
        $connection = $this->mock(PusherBroadcaster::class);
        $broadcast->shouldReceive('connection')->once()->with('reverb')->andReturn($connection);
        $connection->shouldReceive('broadcast')->once()->withArgs(
            fn (array $channels, string $event, array $payload = []): bool => count($channels) === 1
                && $channels[0] instanceof PrivateChannel && $channels[0]->name === $channel
                && $event === 'inbox.changed' && $payload === [],
        );
        $job = new BroadcastInboxChanged($reviewer->id, now()->timestamp, $design);
        $job->handle($broadcast);
        $this->removeMembership($reviewer, $design);
        $job->handle($broadcast);
        $this->postJson($uri, $body)->assertNotFound();
    }

    /** @return array{User, User, int, int, int} */
    private function prepareTeams(): array
    {
        config(['permission.teams' => true]);
        $this->migratePermissionSchema();
        $reviewer = $this->createPortalAdmin();
        $other = User::factory()->create();
        $design = (int) DB::table('teams')->insertGetId(['slug' => 'design', 'name' => 'Design']);
        $support = (int) DB::table('teams')->insertGetId(['slug' => 'support', 'name' => 'Support']);
        $role = Role::create(['name' => 'reviewer', 'team_id' => $design, 'guard_name' => 'web']);
        $role->givePermissionTo(PermissionCatalog::ACCESS, PermissionCatalog::CHANGE_MEMBER_STATUS);
        $siblingRole = Role::create(['name' => 'reviewer', 'team_id' => $support, 'guard_name' => 'web']);
        $siblingRole->givePermissionTo(PermissionCatalog::ACCESS, PermissionCatalog::CHANGE_MEMBER_STATUS);
        $entry = Role::create(['name' => 'entry', 'team_id' => $design, 'guard_name' => 'web']);
        $entry->givePermissionTo(PermissionCatalog::ACCESS);
        $this->enroll($reviewer, $design, $role);
        $this->enroll($reviewer, $support, $siblingRole);
        $this->enroll($other, $design, $entry);

        Route::prefix('api/v1/teams/{team}/notifications')->middleware(['auth:web', ResolveTeamContext::class])
            ->group(function (): void {
                Route::get('/', [NotificationsController::class, 'index']);
                Route::patch('/{notification}/read', [NotificationsController::class, 'read'])->whereUuid('notification');
                Route::post('/presentation', [NotificationsController::class, 'presentForeground']);
                Route::post('/broadcast-auth', AuthorizeInboxBroadcast::class);
            });

        return [$reviewer, $other, $design, $support, $role->id];
    }

    private function enroll(User $user, int $teamId, Role $role): void
    {
        DB::table('team_memberships')->insert(['team_id' => $teamId, 'user_id' => $user->id]);
        DB::table('model_has_roles')->insert([
            'team_id' => $teamId, 'role_id' => $role->id, 'model_type' => $user->getMorphClass(), 'model_id' => $user->id,
        ]);
    }

    private function removeMembership(User $user, int $teamId): void
    {
        DB::table('team_memberships')->where('user_id', $user->id)->where('team_id', $teamId)->delete();
    }

    private function process(): void
    {
        $job = Queue::connection('database')->pop(WriteNotificationInbox::QUEUE);
        $this->assertNotNull($job);
        $job->fire();
    }
}
