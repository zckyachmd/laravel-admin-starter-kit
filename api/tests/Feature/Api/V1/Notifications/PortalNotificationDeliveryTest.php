<?php

namespace Tests\Feature\Api\V1\Notifications;

use App\Events\PortalNotificationCreated;
use App\Models\User;
use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\PortalNotificationType;
use App\Platform\Notifications\SendPortalNotification;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class PortalNotificationDeliveryTest extends TestCase
{
    #[DataProvider('modes')]
    public function test_audiences_select_recipients_without_granting_inbox_access(bool $teams): void
    {
        config(['permission.teams' => $teams]);
        $this->artisan('migrate')->assertSuccessful();

        $first = $this->createPortalAdmin();
        $second = $this->createPortalAdmin();
        $disabled = $this->createPortalAdmin(['is_disabled' => true]);
        $pending = $this->createPortalAdmin(['requires_setup' => true]);
        $member = User::factory()->create();
        $subject = PortalNotificationType::AccessRequestSubmitted;
        $adminRole = (int) Role::query()->where('guard_name', 'web')->where('name', 'admin')->sole()->getKey();
        $sender = app(SendPortalNotification::class);
        Event::fake([PortalNotificationCreated::class]);

        $this->assertSame(1, $sender->send($subject, NotificationAudience::user($first->id), webPush: false));
        $this->assertSame(0, $sender->send($subject, NotificationAudience::user($member->id)));
        $this->assertSame(2, $sender->send($subject, NotificationAudience::global()));
        Event::assertDispatched(PortalNotificationCreated::class,
            fn (PortalNotificationCreated $event): bool => $event->recipientId === $first->id && ! $event->webPush);
        Event::assertDispatched(PortalNotificationCreated::class,
            fn (PortalNotificationCreated $event): bool => $event->recipientId === $second->id && $event->webPush);

        if ($teams) {
            $default = (int) DB::table('portal_teams')->where('slug', 'default')->value('id');
            $sibling = (int) DB::table('portal_teams')->insertGetId(['slug' => 'sibling', 'name' => 'Sibling']);
            DB::table('portal_team_memberships')->insert(['portal_team_id' => $sibling, 'user_id' => $second->id]);

            $this->assertSame(1, $sender->send($subject, NotificationAudience::team($sibling)));
            $this->assertSame(0, $sender->send($subject, NotificationAudience::role($adminRole, $sibling)));

            $teamKey = config('permission.column_names.team_foreign_key');
            $siblingRole = Role::query()->create(['name' => 'admin', 'guard_name' => 'web', $teamKey => $sibling]);
            DB::table('model_has_roles')->insert([
                'role_id' => $siblingRole->id, 'model_id' => $first->id,
                'model_type' => $first->getMorphClass(), $teamKey => $sibling,
            ]);
            $this->assertSame(0, $sender->send($subject, NotificationAudience::role($siblingRole->id, $sibling)));
            DB::table('model_has_roles')->insert([
                'role_id' => $siblingRole->id, 'model_id' => $second->id,
                'model_type' => $second->getMorphClass(), $teamKey => $sibling,
            ]);
            $this->assertSame(1, $sender->send($subject, NotificationAudience::role($siblingRole->id, $sibling)));
            $this->assertSame(2, $sender->send($subject, NotificationAudience::role($adminRole, $default)));

            try {
                $sender->send($subject, NotificationAudience::role($adminRole));
                $this->fail('Expected an explicit team for a scoped role.');
            } catch (DomainException) {
                $this->assertSame(3, $first->notifications()->count());
                $this->assertSame(4, $second->notifications()->count());
            }
        } else {
            $this->assertSame(2, $sender->send($subject, NotificationAudience::role($adminRole)));
            try {
                $sender->send($subject, NotificationAudience::team(1));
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

    public static function modes(): array
    {
        return ['teams enabled' => [true], 'teams disabled' => [false]];
    }
}
