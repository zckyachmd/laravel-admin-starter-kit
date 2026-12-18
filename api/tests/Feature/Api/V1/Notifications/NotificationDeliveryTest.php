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
use Illuminate\Support\Str;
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
            try {
                $this->deliver($subject, NotificationAudience::role($adminRole));
                $this->fail('Expected an explicit team for a scoped role.');
            } catch (DomainException) {
                $this->assertSame(2, $first->notifications()->count());
                $this->assertSame(1, $second->notifications()->count());
            }
        } else {
            $platformRole = (int) Role::query()->where('name', 'super-admin')->sole()->id;
            $this->assertSame(2, $this->deliver($subject, NotificationAudience::role($platformRole)));
            try {
                $this->deliver($subject, NotificationAudience::team((string) Str::uuid7()));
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
        User::factory()->count(100)->create(['is_admin' => true]);
        $last = User::factory()->create(['id' => 'ffffffff-ffff-7fff-bfff-ffffffffffff', 'is_admin' => true]);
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
        $this->assertDatabaseCount('notification_dispatch_candidates', 101);
        $this->assertDatabaseCount('jobs', 1);
        Event::assertDispatchedTimes(NotificationCreated::class, 100);

        $replay = new WriteNotificationInbox($dispatch, $type, $audience, true);
        app()->call([$replay, 'handle']);
        $this->assertDatabaseCount('notifications', 100);
        $this->assertDatabaseCount('jobs', 1);

        $late = User::factory()->create(['is_admin' => true]);
        DB::transaction(fn () => app(PortalPermissions::class)->grant($late));
        $this->processNextInboxJob();
        $this->assertDatabaseCount('notifications', 101);
        $this->assertSame(0, $late->notifications()->count());
        $this->assertSame(1, $last->notifications()->count());
        $this->assertDatabaseEmpty('notification_dispatches');
        $this->assertDatabaseEmpty('notification_dispatch_candidates');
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

    public function test_retry_interval_must_exceed_the_job_timeout_before_enqueueing(): void
    {
        $this->migratePermissionSchema();
        config(['queue.connections.database.retry_after' => WriteNotificationInbox::TIMEOUT]);

        try {
            app(SendNotification::class)->send(NotificationType::AccessRequestSubmitted, NotificationAudience::global());
            $this->fail('Expected the unsafe queue configuration to be rejected.');
        } catch (\RuntimeException $error) {
            $this->assertSame('The notifications queue retry interval must exceed the job timeout.', $error->getMessage());
        }

        $this->assertDatabaseEmpty('notification_dispatches');
        $this->assertDatabaseEmpty('jobs');
        config(['queue.connections.database.retry_after' => WriteNotificationInbox::TIMEOUT + 1]);
        app(SendNotification::class)->send(NotificationType::AccessRequestSubmitted, NotificationAudience::global());
        $this->assertDatabaseCount('jobs', 1);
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
