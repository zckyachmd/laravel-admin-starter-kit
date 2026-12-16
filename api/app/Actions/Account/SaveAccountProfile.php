<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Rules\AccountUsername;

final readonly class SaveAccountProfile
{
    public function __construct(private ActivityRecorder $history) {}

    /** @param array{name: string, username?: string|null} $profile */
    public function __invoke(User $user, array $profile, string $requestId): User
    {
        $connection = $user->getConnection();

        return $connection->transaction(function () use ($user, $profile, $requestId): User {
            $account = User::query()->lockForUpdate()->find($user->id);
            abort_unless($account?->can(PermissionCatalog::MANAGE_OWN_ACCOUNT), 403);

            $account->name = $profile['name'];
            if (array_key_exists('username', $profile)) {
                $account->username = $profile['username'] === null ? null : AccountUsername::normalize($profile['username']);
            }
            $nameChanged = $account->isDirty('name');
            if ($account->isDirty()) {
                abort_unless($account->save(), 500);
                $this->history->profileUpdated($account, $nameChanged, $requestId);
            }

            return $account;
        }, attempts: 3);
    }
}
