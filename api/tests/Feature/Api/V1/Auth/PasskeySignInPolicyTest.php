<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Auth\PasskeySignInContext;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PasskeySignInPolicyTest extends TestCase
{
    use RefreshDatabase;

    public function test_passwordless_is_off_until_separately_configured(): void
    {
        config(['passkey.enabled' => true]);
        $this->assertFalse(PasskeySignInContext::enabled());
        $this->postJson('/api/v1/auth/passkey-sign-in-options')->assertNotFound();
        $this->postJson('/api/v1/auth/passkey-sign-in')->assertNotFound();
    }

    public function test_only_complete_enabled_admin_accounts_without_any_totp_are_eligible(): void
    {
        $actor = User::factory()->create(['is_admin' => true])->refresh();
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
        $actor = User::factory()->create(['is_admin' => true])->refresh();
        $this->actingAs($actor)->getJson('/api/v1/auth/session')->assertOk();
        $this->withSession([PasskeySignInContext::SESSION => [
            'credential_id' => '1',
            'fingerprint' => PasskeySignInContext::fingerprint($actor),
        ]])
            ->getJson('/api/v1/auth/session')->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_only_the_session_bound_to_a_removed_passkey_loses_access(): void
    {
        $actor = User::factory()->create(['is_admin' => true])->refresh();
        config([
            'app.url' => 'http://localhost',
            'app.debug' => false,
            'session.driver' => 'database',
            'cache.default' => 'database',
            'passkey.enabled' => true,
            'passkey.sign_in' => true,
            'passkey.origin' => 'http://localhost',
            'passkey.rp_id' => 'localhost',
            'passkey.user_handle_secret' => str_repeat('synthetic-handle-salt-', 2),
        ]);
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
}
