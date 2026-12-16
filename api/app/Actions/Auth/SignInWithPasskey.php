<?php

namespace App\Actions\Auth;

use App\Models\User;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\PasskeySignInContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Laravel\Passkeys\Actions\GenerateVerificationOptions;
use Laravel\Passkeys\Actions\VerifyPasskey;
use Laravel\Passkeys\Exceptions\InvalidPasskeyException;
use Laravel\Passkeys\Support\WebAuthn;
use Throwable;
use Webauthn\AuthenticatorSelectionCriteria;
use Webauthn\PublicKeyCredential;
use Webauthn\PublicKeyCredentialRequestOptions;

final class SignInWithPasskey
{
    private const PENDING = 'passkey.sign_in.pending';

    public function options(Request $request): array
    {
        $this->requireGuest($request);
        $options = app(GenerateVerificationOptions::class)();
        $request->session()->put(self::PENDING, [
            'until' => now()->timestamp + PasskeyContext::SECONDS,
            'options' => WebAuthn::toJson($options),
        ]);

        return WebAuthn::toBrowserArray($options);
    }

    public function complete(Request $request, #[\SensitiveParameter] array $response): void
    {
        $this->requireGuest($request);
        $pending = $request->session()->pull(self::PENDING);
        if (! is_array($pending) || ! is_int($pending['until'] ?? null)
            || $pending['until'] <= now()->timestamp || ! is_string($pending['options'] ?? null)) {
            abort(409);
        }

        try {
            $json = json_encode($response, JSON_THROW_ON_ERROR);
            abort_if(strlen($json) > 49152, 422);
            $credential = WebAuthn::fromJson($json, PublicKeyCredential::class);
            $options = WebAuthn::fromJson($pending['options'], PublicKeyCredentialRequestOptions::class);
        } catch (Throwable) {
            throw $this->unavailable();
        }

        if ($options->userVerification !== AuthenticatorSelectionCriteria::USER_VERIFICATION_REQUIREMENT_REQUIRED) {
            throw $this->unavailable();
        }

        $verify = app(VerifyPasskey::class);

        try {
            // Resolve the owner first, then lock User before Passkey, as account management does.
            $owner = $verify->getPasskey($credential)->user_id;
            [$user, $passkeyId] = DB::transaction(function () use ($owner, $verify, $credential, $options): array {
                $user = User::query()->lockForUpdate()->find($owner);
                if ($user === null || ! PasskeySignInContext::canStartSession($user)) {
                    throw $this->unavailable();
                }

                $passkey = $verify($credential, $options, $user);

                return [$user, (string) $passkey->getKey()];
            });
        } catch (InvalidPasskeyException) {
            throw $this->unavailable();
        }

        $guard = Auth::guard('web');
        $guard->login($user, false);
        $request->session()->regenerate(true);
        $request->session()->put('password_hash_web', $guard->hashPasswordForCookie($user->getAuthPassword()));
        $request->session()->put(PasskeySignInContext::SESSION, [
            'credential_id' => $passkeyId,
            'fingerprint' => PasskeySignInContext::fingerprint($user),
        ]);
    }

    private function requireGuest(Request $request): void
    {
        PasskeyContext::applyNativeConfiguration($request);
        abort_if($request->user() !== null || $request->session()->has('login.id'), 409);
    }

    private function unavailable(): ValidationException
    {
        return ValidationException::withMessages(['credential' => __('Sign in with your password and required authenticator instead.')]);
    }
}
