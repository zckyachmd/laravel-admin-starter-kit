<?php

namespace App\Platform\Notifications;

use App\Events\NotificationCreated;
use App\Models\User;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Support\Str;
use LogicException;

final readonly class UserFactorRecoveryNotice
{
    public function __construct(private TeamPermissions $teams) {}

    public function record(User $owner, NotificationType $type): void
    {
        $connection = $owner->getConnection();
        if ($connection->transactionLevel() < 1 || ! $type->isPrivateFactorRecovery()) {
            throw new LogicException('A recovery notice must be written with its owner transaction.');
        }

        $id = (string) Str::uuid7();
        $owner->notifications()->create(['id' => $id, 'type' => $type->value, 'data' => []]);
        NotificationCreated::dispatch($id, $owner->id, $type->value, false);
        foreach ($this->teams->eligibleTeams($owner) as $team) {
            // One durable owner notice, with a content-free refresh signal for each eligible live scope.
            NotificationCreated::dispatch($id, $owner->id, $type->value, false, $team['id']);
        }
    }
}
