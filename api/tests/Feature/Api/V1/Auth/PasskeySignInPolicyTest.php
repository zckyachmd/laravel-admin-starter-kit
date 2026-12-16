<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\PasskeySignInContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Fortify;
use Tests\TestCase;

class PasskeySignInPolicyTest extends TestCase
{
    use RefreshDatabase;

    public function test_enabled_switch_cannot_bypass_missing_prerequisites(): void
    {
        config(['auth.passkeys.enabled' => true]);
        $this->assertFalse(PasskeyContext::enabled());
        $this->getJson('/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.passkey_sign_in', false);
        $this->postJson('/api/v1/auth/passkey-sign-in-options')->assertNotFound();
        $this->postJson('/api/v1/auth/passkey-sign-in')->assertNotFound();
    }

    public function test_enabled_admins_with_no_authenticator_or_a_complete_valid_enrollment_are_eligible(): void
    {
        $actor = $this->createPortalAdmin()->refresh();
        $this->assertTrue(PasskeySignInContext::canStartSession($actor));

        $state = $this->enrollment();
        $this->assertTrue(PasskeySignInContext::canStartSession($actor->forceFill($state)));
        $this->assertTrue(PasskeySignInContext::canStartSession($actor->forceFill([
            'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('[]'),
        ])));
        foreach ([
            ['requires_setup' => true],
            ['is_disabled' => true],
            ['two_factor_secret' => null],
            ['two_factor_confirmed_at' => null],
            ['two_factor_recovery_codes' => null],
            ['two_factor_secret' => 'not-encrypted'],
            ['two_factor_secret' => Fortify::currentEncrypter()->encrypt('not valid Base32')],
            ['two_factor_recovery_codes' => 'not-encrypted'],
            ['two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('not JSON')],
            ['two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('{"one": "abc"}')],
            ['two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('[null]')],
        ] as $invalid) {
            $this->assertFalse(PasskeySignInContext::canStartSession($actor->refresh()->forceFill(array_replace($state, $invalid))));
        }
    }

    public function test_disabled_passwordless_sign_in_invalidates_its_old_sessions_without_affecting_password_sign_in(): void
    {
        $actor = $this->createPortalAdmin()->refresh();
        $this->actingAs($actor)->getJson('/api/v1/auth/session')->assertOk();
        $this->withSession([PasskeySignInContext::SESSION => [
            'credential_id' => '1',
            'fingerprint' => PasskeySignInContext::fingerprint($actor),
        ]])
            ->getJson('/api/v1/auth/session')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_only_the_session_bound_to_a_removed_passkey_loses_access(): void
    {
        $actor = $this->createPortalAdmin()->refresh();
        $this->configurePasskeys();
        $key = $actor->passkeys()->create(['name' => 'Synthetic', 'credential_id' => 'YQ', 'credential' => []]);

        $this->actingAs($actor)->getJson('/api/v1/auth/session')->assertOk();
        $this->withSession([PasskeySignInContext::SESSION => [
            'credential_id' => (string) $key->getKey(),
            'fingerprint' => PasskeySignInContext::fingerprint($actor),
        ]])->getJson('/api/v1/auth/session')->assertOk();

        $key->delete();
        $this->getJson('/api/v1/auth/session')->assertUnauthorized();
        $this->actingAs($actor)->getJson('/api/v1/auth/session')->assertOk();
    }

    public function test_passkey_session_for_enrolled_admin_still_requires_its_original_authenticator_state(): void
    {
        $actor = $this->createPortalAdmin()->refresh();
        $this->configurePasskeys();
        $actor->forceFill($this->enrollment())->saveOrFail();
        $key = $actor->passkeys()->create(['name' => 'Synthetic', 'credential_id' => 'YQ', 'credential' => []]);

        $this->actingAs($actor)->withSession([PasskeySignInContext::SESSION => [
            'credential_id' => (string) $key->getKey(),
            'fingerprint' => PasskeySignInContext::fingerprint($actor),
        ]])->getJson('/api/v1/auth/session')->assertOk();

        $actor->forceFill($this->enrollment())->saveOrFail();
        $this->getJson('/api/v1/auth/session')->assertUnauthorized();
    }

    public function test_public_capability_reflects_origin_without_creating_a_session(): void
    {
        $this->configurePasskeys();
        $this->getJson('http://localhost/api/v1/auth/capabilities')->assertOk()
            ->assertJsonPath('data.passkey_sign_in', true)->assertHeaderMissing('Set-Cookie');
        $this->getJson('http://127.0.0.1/api/v1/auth/capabilities')->assertOk()
            ->assertJsonPath('data.passkey_sign_in', false);
    }

    private function enrollment(): array
    {
        $encrypter = Fortify::currentEncrypter();

        return [
            'two_factor_secret' => $encrypter->encrypt(app(TwoFactorAuthenticationProvider::class)->generateSecretKey()),
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => $encrypter->encrypt('["synthetic-fixture-code"]'),
        ];
    }

    private function configurePasskeys(): void
    {
        config([
            'app.url' => 'http://localhost',
            'app.debug' => false,
            'session.driver' => 'database',
            'cache.default' => 'database',
            'auth.passkeys.enabled' => true,
            'auth.passkeys.user_handle_secret' => str_repeat('synthetic-handle-salt-', 2),
        ]);
    }
}
