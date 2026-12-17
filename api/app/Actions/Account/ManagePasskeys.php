<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\PasskeyContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Passkeys\Actions\DeletePasskey;
use Laravel\Passkeys\Actions\GenerateRegistrationOptions;
use Laravel\Passkeys\Actions\GenerateVerificationOptions;
use Laravel\Passkeys\Actions\StorePasskey;
use Laravel\Passkeys\Actions\VerifyPasskey;
use Laravel\Passkeys\Exceptions\InvalidPasskeyException;
use Laravel\Passkeys\Support\WebAuthn;
use Throwable;
use Webauthn\AuthenticatorSelectionCriteria;
use Webauthn\Exception\WebauthnException;
use Webauthn\PublicKeyCredential;
use Webauthn\PublicKeyCredentialCreationOptions;
use Webauthn\PublicKeyCredentialRequestOptions;

final class ManagePasskeys
{
    public function options(Session $session, User $admin, string $kind, #[\SensitiveParameter] ?string $password = null, ?string $purpose = null): array
    {
        $user = $this->currentAdmin($admin);
        if ($kind === 'enroll') {
            $this->authorizePassword($user, $password);
            abort_if($user->passkeys()->count() >= 10, 409);
            $options = app(GenerateRegistrationOptions::class)($user);
        } else {
            abort_unless($user->passkeys()->exists(), 409);
            $options = app(GenerateVerificationOptions::class)($user);
        }

        $session->put($this->sessionKey($kind, $purpose), [
            'fingerprint' => $this->fingerprint($user),
            'until' => now()->timestamp + PasskeyContext::SECONDS,
            'options' => WebAuthn::toJson($options),
        ]);

        return WebAuthn::toBrowserArray($options);
    }

    public function complete(Session $session, User $admin, string $kind, #[\SensitiveParameter] array $response, ?string $name = null, ?string $purpose = null): void
    {
        $pending = $session->pull($this->sessionKey($kind, $purpose));
        DB::transaction(function () use ($admin, $kind, $response, $name, $pending, $purpose): void {
            $user = $this->currentAdmin($admin, lock: true);
            if (! is_array($pending) || ! is_int($pending['until'] ?? null)
                || $pending['until'] <= now()->timestamp || ! is_string($pending['fingerprint'] ?? null)
                || ! hash_equals($this->fingerprint($user), $pending['fingerprint'])
                || ! is_string($pending['options'] ?? null)) {
                abort(409, __('The passkey request expired. Try again.'));
            }

            try {
                $json = json_encode($response, JSON_THROW_ON_ERROR);
                abort_if(strlen($json) > 49152, 422);
                $credential = WebAuthn::fromJson($json, PublicKeyCredential::class);
            } catch (Throwable) {
                throw $this->invalidCredential();
            }

            try {
                if ($kind === 'enroll') {
                    abort_if($user->passkeys()->count() >= 10, 409);
                    $options = WebAuthn::fromJson($pending['options'], PublicKeyCredentialCreationOptions::class);
                    app(StorePasskey::class)($user, $name ?? '', $credential, $options);
                } else {
                    $options = WebAuthn::fromJson($pending['options'], PublicKeyCredentialRequestOptions::class);
                    if ($purpose !== null && $options->userVerification !== AuthenticatorSelectionCriteria::USER_VERIFICATION_REQUIREMENT_REQUIRED) {
                        throw $this->invalidCredential();
                    }
                    app(VerifyPasskey::class)($credential, $options, $user);
                }
            } catch (InvalidPasskeyException|WebauthnException) {
                throw $this->invalidCredential();
            }
        });
    }

    public function remove(User $admin, string $key, #[\SensitiveParameter] string $password): void
    {
        DB::transaction(function () use ($admin, $key, $password): void {
            $user = $this->currentAdmin($admin, lock: true);
            $this->authorizePassword($user, $password);
            $passkey = $user->passkeys()->whereKey($key)->lockForUpdate()->firstOrFail();
            app(DeletePasskey::class)($user, $passkey);
            abort_if($user->passkeys()->whereKey($key)->exists(), 500);
        });
    }

    private function currentAdmin(User $admin, bool $lock = false): User
    {
        $query = User::query();
        $user = ($lock ? $query->lockForUpdate() : $query)->findOrFail($admin->getKey());
        Gate::forUser($user)->authorize(PermissionCatalog::MANAGE_OWN_ACCOUNT);

        return $user;
    }

    private function authorizePassword(User $user, #[\SensitiveParameter] ?string $password): void
    {
        if ($password === null || ! Hash::check($password, $user->getAuthPassword())) {
            throw ValidationException::withMessages(['password' => __('auth.failed')]);
        }
    }

    private function fingerprint(User $user): string
    {
        return hash_hmac('sha256', json_encode([
            $user->getKey(), $user->getAuthPassword(), $user->two_factor_secret, $user->two_factor_confirmed_at,
        ], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }

    private function sessionKey(string $kind, ?string $purpose): string
    {
        return $purpose === null ? 'passkey.account.'.$kind : 'passkey.account.recovery.'.$purpose;
    }

    private function invalidCredential(): ValidationException
    {
        return ValidationException::withMessages(['credential' => __('The passkey could not be verified. Try again.')]);
    }
}
