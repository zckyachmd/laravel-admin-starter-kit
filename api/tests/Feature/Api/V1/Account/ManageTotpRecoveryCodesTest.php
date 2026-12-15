<?php

namespace Tests\Feature\Api\V1\Account;

use App\Actions\Account\ManageTotpRecoveryCodes;
use App\Auth\TotpContext;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Session;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class ManageTotpRecoveryCodesTest extends TestCase
{
    use RefreshDatabase;

    public function test_rotation_returns_new_codes_once_and_a_pending_challenge_consumes_exactly_one(): void
    {
        config(['auth.local_totp_recovery_codes' => true]);
        $authenticator = new class extends Google2FA
        {
            public int $step = 60_000_000;

            public function getTimestamp(): int
            {
                return $this->step;
            }
        };
        $this->app->instance(Google2FA::class, $authenticator);

        $password = 'synthetic-recovery-code-passphrase';
        $admin = User::factory()->create(['is_admin' => true, 'password' => $password]);
        app(EnableTwoFactorAuthentication::class)($admin);
        $admin->forceFill(['two_factor_confirmed_at' => now()])->save();
        $secret = Fortify::currentEncrypter()->decrypt($admin->two_factor_secret);
        $service = app(ManageTotpRecoveryCodes::class);
        $previous = $admin->recoveryCodes();

        try {
            $service->rotate($admin, 'different-fixture-passphrase', $authenticator->getCurrentOtp($secret));
            $this->fail('Rotation requires fresh password confirmation.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('code', $exception->errors());
            $this->assertSame($previous, $admin->refresh()->recoveryCodes());
        }

        $codes = $service->rotate($admin, $password, $authenticator->getCurrentOtp($secret));
        $this->assertCount(8, $codes);
        $this->assertSame([], array_intersect($previous, $codes));
        $this->assertTrue(strval($admin->refresh()->two_factor_recovery_codes) !== json_encode($codes));
        $session = Session::driver();
        $pending = static function () use ($session, $admin): void {
            $session->put('login.id', $admin->id);
            $session->put('auth.totp', ['expires_at' => now()->timestamp + 60, 'fingerprint' => TotpContext::fingerprint($admin)]);
        };

        $this->assertNull($service->consume($session, $codes[0]));
        $pending();
        $this->assertNull($service->consume($session, $previous[0]));
        $this->assertSame($admin->id, $service->consume($session, $codes[0])?->id);
        $this->assertNull($session->get('auth.totp'));
        $this->assertGuest('web');
        $this->assertSame(array_slice($codes, 1), $admin->refresh()->recoveryCodes());

        $pending();
        $this->assertNull($service->consume($session, $codes[0]));
        $this->assertSame($admin->id, $service->consume($session, $codes[1])?->id);
        $this->assertCount(6, $admin->refresh()->recoveryCodes());
    }
}
