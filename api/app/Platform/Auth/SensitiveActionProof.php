<?php

namespace App\Platform\Auth;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Fortify;
use SensitiveParameter;

final class SensitiveActionProof
{
    public function requiresAuthenticator(User $actor): bool
    {
        // Incomplete stored factors must not silently downgrade to password-only.
        return $actor->two_factor_secret !== null || $actor->two_factor_confirmed_at !== null
            || $actor->two_factor_recovery_codes !== null;
    }

    public function verify(
        User $actor,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
    ): void {
        if (! Hash::check($password, $actor->getAuthPassword())) {
            throw ValidationException::withMessages(['password' => __('role-definitions.password_invalid')]);
        }

        if (! $this->requiresAuthenticator($actor)) {
            if ($code !== null) {
                $this->rejectAuthenticator();
            }

            return;
        }

        if (! is_string($actor->two_factor_secret) || $actor->two_factor_secret === ''
            || $actor->two_factor_confirmed_at === null || $code === null
            || config('cache.default') !== 'database'
            || config('cache.stores.database.driver') !== 'database'
            || (config('cache.stores.database.connection') ?? config('database.default')) !== $actor->getConnection()->getName()) {
            $this->rejectAuthenticator();
        }

        try {
            $secret = Fortify::currentEncrypter()->decrypt($actor->two_factor_secret);
        } catch (DecryptException) {
            $this->rejectAuthenticator();
        }

        if (! is_string($secret) || ! app(TwoFactorAuthenticationProvider::class)->verify($secret, $code)) {
            $this->rejectAuthenticator();
        }

        $digest = hash_hmac('sha256', $actor->getKey().':'.$code, config('app.key'));
        if (! Cache::store('database')->add('portal-role-definition:'.$digest, true, 120)) {
            $this->rejectAuthenticator();
        }
    }

    private function rejectAuthenticator(): never
    {
        throw ValidationException::withMessages(['totp_code' => __('role-definitions.authenticator_invalid')]);
    }
}
