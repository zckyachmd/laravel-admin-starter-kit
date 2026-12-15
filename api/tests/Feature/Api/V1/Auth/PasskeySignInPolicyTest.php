<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Platform\Auth\PasskeySignInContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PasskeySignInPolicyTest extends TestCase
{
    use RefreshDatabase;

    public function test_passwordless_is_off_until_separately_configured(): void
    {
        config(['auth.passkeys.enabled' => true]);
        $this->assertFalse(PasskeySignInContext::enabled());
        $this->getJson('/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.passkey_sign_in', false);
        $this->postJson('/api/v1/auth/passkey-sign-in-options')->assertNotFound();
        $this->postJson('/api/v1/auth/passkey-sign-in')->assertNotFound();
    }

    public function test_only_complete_enabled_admin_accounts_without_any_totp_are_eligible(): void
    {
        $actor = $this->createPortalAdmin()->refresh();
        $this->assertTrue(PasskeySignInContext::eligible($actor));

        foreach ([
            ['is_admin' => false],
            ['is_disabled' => true],
            ['requires_setup' => true],
            ['two_factor_secret' => 'synthetic-test-value'],
            ['two_factor_confirmed_at' => now()],
            ['two_factor_recovery_codes' => 'synthetic-test-value'],
            ['two_factor_secret' => 'synthetic-test-value', 'two_factor_confirmed_at' => now()],
        ] as $state) {
            $this->assertFalse(PasskeySignInContext::eligible(clone $actor->forceFill($state)));
            $actor->refresh();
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

    public function test_public_capability_reflects_origin_without_creating_a_session(): void
    {
        $this->configurePasskeys();
        $this->getJson('http://localhost/api/v1/auth/capabilities')->assertOk()
            ->assertJsonPath('data.passkey_sign_in', true)->assertHeaderMissing('Set-Cookie');
        $this->getJson('http://127.0.0.1/api/v1/auth/capabilities')->assertOk()
            ->assertJsonPath('data.passkey_sign_in', false);
    }

    private function configurePasskeys(): void
    {
        config([
            'app.url' => 'http://localhost',
            'app.debug' => false,
            'session.driver' => 'database',
            'cache.default' => 'database',
            'auth.passkeys.enabled' => true,
            'auth.passkeys.sign_in' => true,
            'auth.passkeys.origin' => 'http://localhost',
            'auth.passkeys.rp_id' => 'localhost',
            'auth.passkeys.user_handle_secret' => str_repeat('synthetic-handle-salt-', 2),
        ]);
    }
}
