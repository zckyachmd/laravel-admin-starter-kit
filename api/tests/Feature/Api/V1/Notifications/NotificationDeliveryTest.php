<?php

namespace Tests\Feature\Api\V1\Notifications;

use App\Events\NotificationCreated;
use App\Jobs\Notifications\WriteNotificationInbox;
use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Installation\InstallationState;
use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\SendNotification;
use Database\Seeders\PermissionCatalogSeeder;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class NotificationDeliveryTest extends TestCase
{
    use FreshPermissionSchema;

    #[DataProvider('modes')]
    public function test_audiences_select_recipients_without_granting_inbox_access(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->migratePermissionSchema();

        $first = $this->createPortalAdmin();
        $second = $this->createPortalAdmin();
        $disabled = $this->createPortalAdmin(['is_disabled' => true]);
        $pending = $this->createPortalAdmin(['requires_setup' => true]);
        $member = User::factory()->create();
        $subject = NotificationType::AccessRequestSubmitted;
        $adminRole = (int) Role::query()->where('guard_name', 'web')->where('name', 'admin')->sole()->getKey();
        Event::fake([NotificationCreated::class]);

        app(SendNotification::class)->send($subject, NotificationAudience::user($first->id), webPush: false);
        $this->assertDatabaseEmpty('notifications');
        $this->assertDatabaseCount('jobs', 1);
        $this->processNextInboxJob();
        $this->assertDatabaseCount('notifications', 1);
        $this->assertSame(0, $this->deliver($subject, NotificationAudience::user($member->id)));
        $this->assertSame(2, $this->deliver($subject, NotificationAudience::global()));
        Event::assertDispatched(NotificationCreated::class,
            fn (NotificationCreated $event): bool => $event->recipientId === $first->id && ! $event->webPush);
        Event::assertDispatched(NotificationCreated::class,
            fn (NotificationCreated $event): bool => $event->recipientId === $second->id && $event->webPush);

        if ($teams) {
            $default = (int) DB::table('teams')->where('slug', 'default')->value('id');
            $sibling = (int) DB::table('teams')->insertGetId(['slug' => 'sibling', 'name' => 'Sibling']);
            DB::table('team_memberships')->insert(['team_id' => $sibling, 'user_id' => $second->id]);

            $this->assertSame(1, $this->deliver($subject, NotificationAudience::team($sibling)));
            $this->assertSame(0, $this->deliver($subject, NotificationAudience::role($adminRole, $sibling)));

            $teamKey = config('permission.column_names.team_foreign_key');
            $siblingRole = Role::query()->create(['name' => 'admin', 'guard_name' => 'web', $teamKey => $sibling]);
            DB::table('model_has_roles')->insert([
                'role_id' => $siblingRole->id, 'model_id' => $first->id,
                'model_type' => $first->getMorphClass(), $teamKey => $sibling,
            ]);
            $this->assertSame(0, $this->deliver($subject, NotificationAudience::role($siblingRole->id, $sibling)));
            DB::table('model_has_roles')->insert([
                'role_id' => $siblingRole->id, 'model_id' => $second->id,
                'model_type' => $second->getMorphClass(), $teamKey => $sibling,
            ]);
            $this->assertSame(1, $this->deliver($subject, NotificationAudience::role($siblingRole->id, $sibling)));
            $this->assertSame(2, $this->deliver($subject, NotificationAudience::role($adminRole, $default)));

            try {
                $this->deliver($subject, NotificationAudience::role($adminRole));
                $this->fail('Expected an explicit team for a scoped role.');
            } catch (DomainException) {
                $this->assertSame(3, $first->notifications()->count());
                $this->assertSame(4, $second->notifications()->count());
            }
        } else {
            $this->assertSame(2, $this->deliver($subject, NotificationAudience::role($adminRole)));
            try {
                $this->deliver($subject, NotificationAudience::team(1));
                $this->fail('The teams-disabled mode must reject team audiences.');
            } catch (DomainException) {
                $this->assertSame(3, $first->notifications()->count());
                $this->assertSame(2, $second->notifications()->count());
            }
        }

        foreach ([$disabled, $pending, $member] as $ineligible) {
            $this->assertSame(0, $ineligible->notifications()->count());
        }
    }

    public function test_large_send_advances_in_bounded_batches_and_replay_cannot_write_or_enqueue_twice(): void
    {
        $this->migratePermissionSchema();
        User::factory()->count(101)->create(['is_admin' => true]);
        InstallationState::create(true);
        $this->seed(PermissionCatalogSeeder::class);
        Event::fake([NotificationCreated::class]);

        $sender = app(SendNotification::class);
        $type = NotificationType::AccessRequestSubmitted;
        $audience = NotificationAudience::global();
        $dispatch = $sender->send($type, $audience);
        $this->assertDatabaseEmpty('notifications');
        $this->assertDatabaseCount('jobs', 1);

        $connection = DB::connection();
        $connection->flushQueryLog();
        $connection->enableQueryLog();
        try {
            $this->processNextInboxJob();
            $this->assertLessThan(22, count($connection->getQueryLog()));
        } finally {
            $connection->disableQueryLog();
        }
        $this->assertDatabaseCount('notifications', 100);
        $this->assertDatabaseCount('jobs', 1);
        Event::assertDispatchedTimes(NotificationCreated::class, 100);

        $replay = new WriteNotificationInbox($dispatch, $type, $audience, true);
        app()->call([$replay, 'handle']);
        $this->assertDatabaseCount('notifications', 100);
        $this->assertDatabaseCount('jobs', 1);

        $late = User::factory()->create(['is_admin' => true]);
        DB::transaction(fn () => app(PortalPermissions::class)->syncAccountAccess($late));
        $this->processNextInboxJob();
        $this->assertDatabaseCount('notifications', 101);
        $this->assertSame(0, $late->notifications()->count());
        $this->assertDatabaseEmpty('notification_dispatches');
        $this->assertDatabaseEmpty('jobs');

        app()->call([$replay, 'handle']);
        $this->assertDatabaseCount('notifications', 101);
        Event::assertDispatchedTimes(NotificationCreated::class, 101);
    }

    public function test_dispatch_and_first_queue_job_roll_back_together(): void
    {
        $this->migratePermissionSchema();

        DB::beginTransaction();
        try {
            $dispatch = app(SendNotification::class)->send(
                NotificationType::AccessRequestSubmitted,
                NotificationAudience::global(),
            );
            $this->assertDatabaseHas('notification_dispatches', ['id' => $dispatch]);
            $this->assertDatabaseCount('jobs', 1);
        } finally {
            DB::rollBack();
        }

        $this->assertDatabaseEmpty('notification_dispatches');
        $this->assertDatabaseEmpty('jobs');
    }

    private function deliver(NotificationType $type, NotificationAudience $audience): int
    {
        $before = DB::table('notifications')->count();
        app(SendNotification::class)->send($type, $audience);
        $this->processNextInboxJob();

        return DB::table('notifications')->count() - $before;
    }

    private function processNextInboxJob(): void
    {
        $job = Queue::connection('database')->pop(WriteNotificationInbox::QUEUE);
        $this->assertNotNull($job);
        $job->fire();
    }

    public static function modes(): array
    {
        return ['teams enabled' => [true], 'teams disabled' => [false]];
    }
}
