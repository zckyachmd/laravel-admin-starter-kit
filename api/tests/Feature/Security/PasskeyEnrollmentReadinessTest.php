<?php

namespace Tests\Feature\Security;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Laravel\Fortify\Features;
use Laravel\Passkeys\Actions\GenerateRegistrationOptions;
use Laravel\Passkeys\Passkeys;
use Laravel\Passkeys\Support\WebAuthn;
use Tests\TestCase;
use Webauthn\AuthenticatorAttestationResponseValidator;
use Webauthn\PublicKeyCredentialCreationOptions;

class PasskeyEnrollmentReadinessTest extends TestCase
{
    use RefreshDatabase;

    public function test_native_registration_options_for_one_synthetic_admin_without_enabling_passkeys(): void
    {
        $this->assertFalse(Features::enabled(Features::passkeys()));
        $this->assertFalse(Passkeys::shouldRegisterRoutes());
        $this->assertTrue(Schema::hasTable('passkeys'));

        try {
            config([
                'passkeys.relying_party_id' => 'localhost',
                'passkeys.allowed_origins' => ['http://localhost:8000'],
                'passkeys.timeout' => 60_000,
            ]);

            $record = User::factory()->create([
                'name' => 'Synthetic Passkey Admin',
                'email' => 'passkey-admin@example.test',
                'is_admin' => true,
                'is_disabled' => false,
            ]);
            $this->assertTrue($record->is_admin && ! $record->is_disabled);
            $admin = $record;

            $generate = app(GenerateRegistrationOptions::class);
            $options = $generate($admin);
            $next = $generate($admin);
            $browser = WebAuthn::toBrowserArray($options);
            $roundTrip = WebAuthn::fromJson(
                json_encode($browser, JSON_THROW_ON_ERROR),
                PublicKeyCredentialCreationOptions::class,
            );

            $this->assertSame(['http://localhost:8000'], Passkeys::allowedOrigins());
            $this->assertSame('localhost', $browser['rp']['id']);
            $this->assertSame('required', $browser['authenticatorSelection']['residentKey']);
            $this->assertSame('required', $browser['authenticatorSelection']['userVerification']);
            $this->assertSame('none', $browser['attestation']);
            $this->assertSame(60_000, $browser['timeout']);
            $this->assertSame($admin->email, $browser['user']['name']);
            $handle = $admin->getPasskeyUserHandle();
            $admin->name = 'Renamed Synthetic Passkey Admin';
            $this->assertTrue($handle === $roundTrip->user->id, 'User handle round-trips without exposing it.');
            $this->assertTrue($handle === $admin->getPasskeyUserHandle(), 'Public display changes do not change the account handle.');
            $this->assertTrue($handle !== $admin->email && $handle !== (string) $admin->getKey(), 'The account handle is opaque.');
            $this->assertSame(32, strlen($options->challenge));
            $this->assertTrue($options->challenge !== $next->challenge, 'Registration produces fresh challenge bytes.');
            $this->assertTrue($roundTrip->challenge === $options->challenge, 'Browser request options preserve the challenge.');
            $this->assertSame([], $options->excludeCredentials);
            $this->assertInstanceOf(AuthenticatorAttestationResponseValidator::class, WebAuthn::attestationValidator());
            $this->assertFalse($admin->hasPasskeysEnabled());
            $this->assertDatabaseCount('passkeys', 0);
        } finally {
            WebAuthn::flush();
        }

        $this->assertDatabaseCount('passkeys', 0);
        $this->assertFalse(Features::enabled(Features::passkeys()));
        $this->postJson('/api/v1/auth/login/passkey')->assertNotFound();
        $this->postJson('/user/passkeys')->assertNotFound();
    }
}
