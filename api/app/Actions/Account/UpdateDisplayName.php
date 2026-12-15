<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;

final class UpdateDisplayName
{
    public function __invoke(User $user, string $name): User
    {
        $connection = $user->getConnection();

        return $connection->transaction(function () use ($connection, $user, $name): User {
            $account = User::query()->lockForUpdate()->find($user->id);
            abort_unless($account?->can(PortalCapability::ManageOwnAccount->value), 403);

            if ($account->name !== $name) {
                $account->name = $name;
                abort_unless($account->save(), 500);
                $connection->table('account_profile_audits')->insert([
                    'actor_id' => $account->id,
                    'created_at' => now('UTC'),
                ]);
            }

            return $account;
        }, attempts: 3);
    }
}
