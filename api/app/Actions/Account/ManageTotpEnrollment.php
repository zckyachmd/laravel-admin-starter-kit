<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;
use App\Platform\Auth\TotpContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Fortify;

final class ManageTotpEnrollment
{
    private const SESSION_KEY = 'auth.totp_enrollment';

    public const LIFETIME = 300;

    public function begin(Session $session, User $admin, #[\SensitiveParameter] string $password): string
    {
        $this->requireDatabaseSessions();

        return DB::transaction(function () use ($session, $admin, $password): string {
            $user = $this->editable($admin);
            if (! Hash::check($password, $user->getAuthPassword())) {
                throw ValidationException::withMessages(['password' => __('auth.failed')]);
            }

            $secret = app(TwoFactorAuthenticationProvider::class)->generateSecretKey();
            $session->put(self::SESSION_KEY, [
                'expires_at' => now()->timestamp + self::LIFETIME,
                'fingerprint' => TotpContext::fingerprint($user),
                'secret' => Fortify::currentEncrypter()->encrypt($secret),
            ]);

            return $secret;
        });
    }

    public function confirm(Session $session, User $admin, #[\SensitiveParameter] string $code): void
    {
        $this->requireDatabaseSessions();

        DB::transaction(function () use ($session, $admin, $code): void {
            $user = $this->editable($admin);
            $pending = $session->get(self::SESSION_KEY);

            if (! is_array($pending) || ! is_int($pending['expires_at'] ?? null)
                || $pending['expires_at'] <= now()->timestamp || ! is_string($pending['fingerprint'] ?? null)
                || ! is_string($pending['secret'] ?? null)
                || ! hash_equals($pending['fingerprint'], TotpContext::fingerprint($user))) {
                $this->cancel($session);
                abort(409, __('auth.failed'));
            }

            // The Fortify action validates the authenticator before saving the factor.
            $user->forceFill(['two_factor_secret' => $pending['secret']]);
            app(ConfirmTwoFactorAuthentication::class)($user, $code);
            abort_unless($user->refresh()->hasEnabledTwoFactorAuthentication(), 500);

            DB::table(config('session.table'))->where('user_id', $user->getKey())->delete();
        });

        $this->cancel($session);
    }

    public function cancel(Session $session): void
    {
        $session->forget(self::SESSION_KEY);
    }

    private function editable(User $admin): User
    {
        $user = User::query()->lockForUpdate()->find($admin->getAuthIdentifier());
        abort_if($user === null, 401);
        Gate::forUser($user)->authorize(PortalCapability::ManageOwnAccount->value);

        // Enrollment is not a replacement or recovery mechanism.
        abort_if($user->two_factor_secret !== null || $user->two_factor_confirmed_at !== null, 409);

        return $user;
    }

    private function requireDatabaseSessions(): void
    {
        abort_unless(TotpContext::enrollmentEnabled(), 404);
        abort_unless(config('session.driver') === 'database'
            && in_array(config('session.connection'), [null, config('database.default')], true), 503);
    }
}
