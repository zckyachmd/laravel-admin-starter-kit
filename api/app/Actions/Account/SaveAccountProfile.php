<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Rules\AccountUsername;

final class SaveAccountProfile
{
    /** @param array{name: string, username?: string|null} $profile */
    public function __invoke(User $user, array $profile): User
    {
        $connection = $user->getConnection();

        return $connection->transaction(function () use ($connection, $user, $profile): User {
            $account = User::query()->lockForUpdate()->find($user->id);
            abort_unless($account?->can(PermissionCatalog::MANAGE_OWN_ACCOUNT), 403);

            $account->name = $profile['name'];
            if (array_key_exists('username', $profile)) {
                $account->username = $profile['username'] === null ? null : AccountUsername::normalize($profile['username']);
            }
            if ($account->isDirty()) {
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
