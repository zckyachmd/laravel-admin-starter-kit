<?php

namespace Tests\Feature;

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
}
