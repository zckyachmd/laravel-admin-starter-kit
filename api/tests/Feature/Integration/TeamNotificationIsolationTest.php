<?php

namespace Tests\Feature\Integration;

use App\Events\NotificationCreated;
use App\Http\Controllers\Api\V1\Notifications\AuthorizeInboxBroadcast;
use App\Http\Controllers\Api\V1\Notifications\NotificationsController;
use App\Http\Middleware\ResolveTeamContext;
use App\Jobs\Notifications\BroadcastInboxChanged;
use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\Team;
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
        $designPublicId = Team::query()->whereKey($design)->value('public_id');
        $designUri = "/api/v1/teams/$designPublicId/notifications";
        $supportPublicId = Team::query()->whereKey($support)->value('public_id');
        $supportUri = "/api/v1/teams/$supportPublicId/notifications";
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

    public function test_inbox_paginates_older_unread_and_rejects_cursors_outside_their_authorized_scope(): void
    {
        [$reviewer, $other, $design, $support] = $this->prepareTeams();
        $secondReviewer = $this->createPortalAdmin();
        $uuid = static fn (int $number): string => sprintf('00000000-0000-4000-8000-%012d', $number);
        $seed = static function (int $number, ?int $team, bool $read = false) use ($reviewer, $uuid): array {
            return [
                'id' => $uuid($number), 'type' => NotificationType::AccessRequestSubmitted->value,
                'notifiable_type' => $reviewer->getMorphClass(), 'notifiable_id' => $reviewer->id,
                'team_id' => $team, 'data' => '{}',
                'created_at' => $number <= 15 ? '2026-12-16 08:00:00' : '2026-12-16 09:00:00',
                'read_at' => $read ? '2026-12-16 10:00:00' : null,
            ];
        };
        DB::table('notifications')->insert([
            ...array_map(fn (int $n): array => $seed($n, $design, $n > 30), range(1, 60)),
            ...array_map(fn (int $n): array => $seed($n, null), range(101, 130)),
            $seed(201, $support),
        ]);

        $this->actingAs($reviewer);
        $designPublicId = Team::query()->whereKey($design)->value('public_id');
        $designUri = "/api/v1/teams/$designPublicId/notifications";
        $instanceUri = '/api/v1/notifications';
        $query = static fn (string $filter, string $cursor): string => '?'.http_build_query(['filter' => $filter, 'cursor' => $cursor]);

        $all = $this->getJson($designUri)->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('meta.unread_count', 30)->assertJsonPath('data.0.id', $uuid(60))
            ->assertJsonPath('data.24.id', $uuid(36))->json('meta.next_cursor');
        $this->assertIsString($all);
        $this->getJson($designUri.$query('all', $all))->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('data.0.id', $uuid(35))->assertJsonPath('data.24.id', $uuid(11));
        $this->getJson($designUri.$query('unread', $all))->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $this->getJson($instanceUri.$query('all', $all))->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $supportPublicId = Team::query()->whereKey($support)->value('public_id');
        $this->getJson("/api/v1/teams/$supportPublicId/notifications".$query('all', $all))
            ->assertUnprocessable()->assertJsonValidationErrors('cursor');

        $unread = $this->getJson("$designUri?filter=unread")->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('data.0.id', $uuid(30))->assertJsonPath('data.24.id', $uuid(6))->json('meta.next_cursor');
        $this->assertIsString($unread);
        $this->getJson($designUri.$query('unread', $unread))->assertOk()->assertJsonCount(5, 'data')
            ->assertJsonPath('data.0.id', $uuid(5))->assertJsonPath('data.4.id', $uuid(1))
            ->assertJsonPath('meta.next_cursor', null);
        $older = $uuid(1);
        $this->patchJson("$instanceUri/$older/read")->assertNotFound();
        $marked = $this->patchJson("$designUri/$older/read")->assertOk()
            ->assertJsonPath('meta.unread_count', 29)->json('data.read_at');
        $this->assertIsString($marked);
        $this->patchJson("$designUri/$older/read")->assertOk()
            ->assertJsonPath('data.read_at', $marked)->assertJsonPath('meta.unread_count', 29);
        $this->getJson($designUri.$query('unread', $unread))->assertOk()->assertJsonCount(4, 'data')
            ->assertJsonPath('meta.unread_count', 29);
        $this->getJson($designUri.$query('unread', $unread.'invalid'))->assertUnprocessable()
            ->assertJsonValidationErrors('cursor');
        $this->getJson("$designUri?filter=other")->assertUnprocessable()->assertJsonValidationErrors('filter');

        $instanceCursor = $this->getJson($instanceUri)->assertOk()->assertJsonPath('meta.unread_count', 30)
            ->json('meta.next_cursor');
        $this->assertIsString($instanceCursor);
        $this->getJson($instanceUri.$query('all', $instanceCursor))->assertOk()->assertJsonCount(5, 'data')
            ->assertJsonPath('data.0.id', $uuid(105))->assertJsonPath('meta.next_cursor', null);
        $this->actingAs($secondReviewer)->getJson($instanceUri.$query('all', $instanceCursor))
            ->assertUnprocessable()->assertJsonValidationErrors('cursor');
        $this->actingAs($other)->getJson($designUri.$query('all', $all))->assertForbidden();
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
        $designPublicId = Team::query()->whereKey($design)->value('public_id');
        $supportPublicId = Team::query()->whereKey($support)->value('public_id');
        $channel = "private-portal.inbox.{$reviewer->public_id}.team.$designPublicId";
        $uri = self::ORIGIN."/api/v1/teams/$designPublicId/notifications/broadcast-auth";
        $body = ['socket_id' => '123.456', 'channel_name' => $channel];
        $this->postJson($uri, $body)->assertOk()
            ->assertExactJson(['auth' => self::KEY.':'.hash_hmac('sha256', '123.456:'.$channel, self::SECRET)]);
        $this->postJson($uri, [...$body, 'channel_name' => "private-portal.inbox.{$other->public_id}.team.$designPublicId"])->assertForbidden();
        $this->postJson($uri, [...$body, 'channel_name' => "private-portal.inbox.{$reviewer->public_id}.team.$supportPublicId"])->assertForbidden();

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
        $design = (int) DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'design', 'name' => 'Design']);
        $support = (int) DB::table('teams')->insertGetId(['public_id' => (string) Str::uuid7(), 'slug' => 'support', 'name' => 'Support']);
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
