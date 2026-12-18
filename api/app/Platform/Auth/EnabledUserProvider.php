<?php

namespace App\Platform\Auth;

use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Auth\EloquentUserProvider;
use Illuminate\Contracts\Auth\Authenticatable;

class EnabledUserProvider extends EloquentUserProvider
{
    public function retrieveById($identifier)
    {
        // A session from before the UUID cutover is no longer an authenticated session.
        return is_string($identifier) && PublicIds::valid($identifier)
            ? parent::retrieveById($identifier) : null;
    }

    public function retrieveByToken($identifier, #[\SensitiveParameter] $token)
    {
        return is_string($identifier) && PublicIds::valid($identifier)
            ? parent::retrieveByToken($identifier, $token) : null;
    }

    public function retrieveByCredentials(#[\SensitiveParameter] array $credentials)
    {
        // A missing username alias is sent through Fortify as an identifier without an @.
        if (is_string($email = $credentials['email'] ?? null) && ! str_contains($email, '@')) {
            return null;
        }

        return parent::retrieveByCredentials([...$credentials, 'is_disabled' => false, 'requires_setup' => false]);
    }

    public function rehashPasswordIfRequired(Authenticatable $user, #[\SensitiveParameter] array $credentials, bool $force = false): void
    {
        if (! $user instanceof User) {
            parent::rehashPasswordIfRequired($user, $credentials, $force);

            return;
        }

        $verifiedHash = $user->getAuthPassword();

        if (! $force && ! $this->hasher->needsRehash($verifiedHash)) {
            return;
        }

        $user->getConnection()->transaction(function () use ($user, $credentials, $force, $verifiedHash): void {
            $current = $user->newQuery()->lockForUpdate()->find($user->getKey());

            if ($current === null || $current->is_disabled || $current->requires_setup || ! hash_equals($current->getAuthPassword(), $verifiedHash)) {
                // Do not bind the guard's original user instance to a credential it did not verify.
                return;
            }

            parent::rehashPasswordIfRequired($user, $credentials, $force);
        });
    }
}
