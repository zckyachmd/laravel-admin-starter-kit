<?php

namespace App\Actions\Portal\Users;

use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Session;

class ChangeUserStatus
{
    public function handle(int $actorId, int $targetId, bool $disabled): User
    {
        $connection = (new User)->getConnection();

        return $connection->transaction(function () use ($connection, $actorId, $targetId, $disabled): User {
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_unless($actor?->can(PortalCapability::ChangeMemberStatus->value), 403);

            $target = User::query()->lockForUpdate()->findOrFail($targetId);
            abort_if($target->is_admin, 409);
            abort_if(! $disabled && $target->requires_setup, 409, __('invitations.setup_required'));

            abort_unless(
                config('session.driver') === 'database'
                && (config('session.connection') ?? config('database.default')) === $connection->getName()
                && Session::getHandler() instanceof DatabaseSessionHandler,
                503,
            );

            $previous = $target->is_disabled;
            if ($previous === $disabled) {
                return $target;
            }

            $target->is_disabled = $disabled;
            $target->setRememberToken(null);
            abort_unless($target->save(), 500);

            $connection->table(config('session.table'))->where('user_id', $target->id)->delete();

            $connection->table('user_status_audits')->insert([
                'actor_id' => $actor->id,
                'target_id' => $target->id,
                'old_is_disabled' => $previous,
                'new_is_disabled' => $disabled,
                'created_at' => now('UTC'),
            ]);

            return $target;
        }, attempts: 3);
    }
}
