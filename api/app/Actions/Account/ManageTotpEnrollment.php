<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\TotpContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Events\TwoFactorAuthenticationConfirmed;
use Laravel\Fortify\Events\TwoFactorAuthenticationDisabled;
use Laravel\Fortify\Fortify;
use Laravel\Fortify\RecoveryCode;
use SensitiveParameter;

final class ManageTotpEnrollment
{
    private const SESSION_KEY = 'auth.totp_enrollment';

    public const LIFETIME = 300;

    /** @return array{enrollment_id: string, secret: string, expires_in: int} */
    public function begin(Session $session, User $admin, #[SensitiveParameter] string $password): array
    {
        $this->requireDatabaseSessions();

        return DB::transaction(function () use ($session, $admin, $password): array {
            $user = $this->editable($admin);
            if (! Hash::check($password, $user->getAuthPassword())) {
                throw ValidationException::withMessages(['password' => __('auth.failed')]);
            }

            $id = (string) Str::uuid();
            $secret = app(TwoFactorAuthenticationProvider::class)->generateSecretKey();
            $session->put(self::SESSION_KEY, [
                'id' => $id,
                'expires_at' => now()->timestamp + self::LIFETIME,
                'fingerprint' => TotpContext::fingerprint($user),
                'secret' => Fortify::currentEncrypter()->encrypt($secret),
            ]);

            return ['enrollment_id' => $id, 'secret' => $secret, 'expires_in' => self::LIFETIME];
        });
    }

    /** @return list<string> */
    public function verify(Session $session, User $admin, string $id, #[SensitiveParameter] string $code): array
    {
        $this->requireDatabaseSessions();

        return DB::transaction(function () use ($session, $admin, $id, $code): array {
            $pending = $this->pending($session, $this->editable($admin), $id);
            abort_if(isset($pending['codes']), 409, __('auth.failed'));

            $encrypter = Fortify::currentEncrypter();
            if (! app(TwoFactorAuthenticationProvider::class)->verify($encrypter->decrypt($pending['secret']), $code)) {
                throw ValidationException::withMessages(['code' => __('The provided two factor authentication code was invalid.')]);
            }

            $codes = array_map(static fn (): string => RecoveryCode::generate(), range(1, 8));
            $pending['codes'] = $encrypter->encrypt(json_encode($codes, JSON_THROW_ON_ERROR));
            $session->put(self::SESSION_KEY, $pending);

            return $codes;
        });
    }

    public function confirm(Session $session, User $admin, string $id): int
    {
        $this->requireDatabaseSessions();

        $revision = DB::transaction(function () use ($session, $admin, $id): int {
            $user = $this->editable($admin);
            $pending = $this->pending($session, $user, $id);
            abort_unless(is_string($pending['codes'] ?? null), 409, __('auth.failed'));

            $user->forceFill([
                'two_factor_secret' => $pending['secret'],
                'two_factor_recovery_codes' => $pending['codes'],
                'two_factor_confirmed_at' => now(),
            ]);
            $user->mfa_revision++;
            $user->setRememberToken(Str::random(60));
            abort_unless($user->save(), 500);
            DB::table(config('session.table'))->where('user_id', $user->getKey())->delete();
            DB::afterCommit(fn () => TwoFactorAuthenticationConfirmed::dispatch($user));

            return $user->mfa_revision;
        });

        $this->cancel($session);

        return $revision;
    }

    public function disable(
        Session $session,
        User $admin,
        #[SensitiveParameter] string $password,
        AuditLogWriter $audit,
    ): int {
        $this->requireDatabaseSessions();
        $connection = $admin->getConnection();
        $revision = $connection->transaction(function () use ($connection, $admin, $password, $audit): int {
            $user = User::query()->lockForUpdate()->findOrFail($admin->getAuthIdentifier());
            Gate::forUser($user)->authorize(PermissionCatalog::MANAGE_OWN_ACCOUNT);
            abort_unless($user->hasEnabledTwoFactorAuthentication(), 409);
            if (! Hash::check($password, $user->getAuthPassword())) {
                throw ValidationException::withMessages(['password' => __('auth.failed')]);
            }

            $user->forceFill([
                'two_factor_secret' => null,
                'two_factor_recovery_codes' => null,
                'two_factor_confirmed_at' => null,
            ]);
            $user->mfa_revision++;
            $user->setRememberToken(Str::random(60));
            abort_unless($user->save(), 500);

            $connection->table(config('session.table'))->where('user_id', $user->getKey())->delete();
            $audit->record($connection, $user->id, $user->id, 'account_two_factor_disabled', 'Account two-factor authentication disabled');
            $connection->afterCommit(fn () => TwoFactorAuthenticationDisabled::dispatch($user));

            return $user->mfa_revision;
        });

        $this->cancel($session);

        return $revision;
    }

    public function cancel(Session $session, ?string $id = null): void
    {
        if ($id === null || $session->get(self::SESSION_KEY.'.id') === $id) {
            $session->forget(self::SESSION_KEY);
        }
    }

    /** @return array{id: string, expires_at: int, fingerprint: string, secret: string, codes?: string} */
    private function pending(Session $session, User $user, string $id): array
    {
        $pending = $session->get(self::SESSION_KEY);
        if (! is_array($pending) || ! is_string($pending['id'] ?? null)
            || ! is_int($pending['expires_at'] ?? null) || $pending['expires_at'] <= now()->timestamp
            || ! is_string($pending['fingerprint'] ?? null) || ! is_string($pending['secret'] ?? null)
            || ! hash_equals($pending['fingerprint'], TotpContext::fingerprint($user))) {
            $this->cancel($session);
            abort(409, __('auth.failed'));
        }

        // Do not discard a valid setup owned by a different tab in this session.
        abort_unless(hash_equals($pending['id'], $id), 409, __('auth.failed'));

        return $pending;
    }

    private function editable(User $admin): User
    {
        $user = User::query()->lockForUpdate()->find($admin->getAuthIdentifier());
        abort_if($user === null, 401);
        Gate::forUser($user)->authorize(PermissionCatalog::MANAGE_OWN_ACCOUNT);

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
