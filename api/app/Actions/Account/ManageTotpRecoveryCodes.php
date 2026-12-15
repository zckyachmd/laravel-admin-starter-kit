<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PortalCapability;
use App\Platform\Auth\TotpContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\GenerateNewRecoveryCodes;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Fortify;
use SensitiveParameter;

/** Callers must not log proofs, codes, or responses. */
final class ManageTotpRecoveryCodes
{
    /** @return list<string> */
    public function rotate(User $admin, #[SensitiveParameter] string $password, #[SensitiveParameter] string $authenticatorCode): array
    {
        abort_unless(TotpContext::backupCodesEnabled(), 404);

        return $admin->getConnection()->transaction(function () use ($admin, $password, $authenticatorCode): array {
            $account = User::query()->lockForUpdate()->findOrFail($admin->getAuthIdentifier());
            Gate::forUser($account)->authorize(PortalCapability::ManageOwnAccount->value);
            $secret = $account->two_factor_secret;

            if (! $account->hasEnabledTwoFactorAuthentication() || ! is_string($secret)
                || strlen($password) > 72 || str_contains($password, "\0")
                || ! Hash::check($password, $account->getAuthPassword())
                || preg_match('/\A[0-9]{6}\z/', $authenticatorCode) !== 1
                || ! app(TwoFactorAuthenticationProvider::class)->verify(Fortify::currentEncrypter()->decrypt($secret), $authenticatorCode)) {
                throw ValidationException::withMessages(['code' => __('auth.failed')]);
            }

            $previous = $account->two_factor_recovery_codes;
            app(GenerateNewRecoveryCodes::class)($account);
            $account->refresh();
            abort_if($previous === $account->two_factor_recovery_codes, 500);

            return array_values($account->recoveryCodes());
        });
    }

    /**
     * Consume one code after a normal password challenge. This does not sign in a session;
     * the caller must establish it only after this transaction commits.
     */
    public function consume(Session $session, #[SensitiveParameter] string $recoveryCode): ?User
    {
        abort_unless(TotpContext::backupCodesEnabled(), 404);
        $pending = $session->get('auth.totp');
        $id = $session->get('login.id');
        if (! is_int($id) || ! is_array($pending) || ! is_int($pending['expires_at'] ?? null)
            || ! is_string($pending['fingerprint'] ?? null)
            || preg_match('/\A[A-Za-z0-9]{10}-[A-Za-z0-9]{10}\z/', $recoveryCode) !== 1) {
            return null;
        }

        $account = (new User)->getConnection()->transaction(function () use ($id, $pending, $recoveryCode): ?User {
            $user = User::query()->lockForUpdate()->find($id);
            if (! $user?->can('access-admin') || ! $user->hasEnabledTwoFactorAuthentication()
                || $pending['expires_at'] <= now()->timestamp
                || ! hash_equals($pending['fingerprint'], TotpContext::fingerprint($user))) {
                return null;
            }

            $codes = $user->recoveryCodes();
            foreach ($codes as $index => $code) {
                if (hash_equals($code, $recoveryCode)) {
                    // Keep Fortify's storage format, but do not emit its raw-code replacement event.
                    unset($codes[$index]);
                    $user->forceFill([
                        'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt(
                            json_encode(array_values($codes), JSON_THROW_ON_ERROR),
                        ),
                    ]);
                    abort_unless($user->save(), 500);

                    return $user;
                }
            }

            return null;
        });

        if ($account !== null) {
            $session->forget(['auth.totp', 'login.id', 'login.remember']);
        }

        return $account;
    }
}
