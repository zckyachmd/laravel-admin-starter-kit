<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Actions\Account\ChangePassword;
use App\Http\Middleware\TrustDevelopmentTls;
use App\Platform\Auth\TotpContext;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Actions\GenerateNewRecoveryCodes;
use Laravel\Fortify\Features;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class FortifyTotpEnrollmentTest extends TestCase
{
    use RefreshDatabase;

    public function createApplication(): Application
    {
        $variables = match ($this->name()) {
            'test_confirmed_synthetic_admin_completes_native_browser_challenge',
            'test_self_service_disable_requires_current_password_in_an_authenticated_session',
            'test_verified_setup_cannot_be_activated_from_replaced_or_expired_attempt' => ['AUTH_TOTP_ENABLED' => 'true'],
            'test_local_backup_code_rotation_and_password_then_recovery_sign_in' => ['AUTH_TOTP_ENABLED' => 'true'],
            'test_deployment_can_enroll_rotate_and_recover_with_explicit_opt_ins' => [
                'APP_ENV' => 'production', 'AUTH_TOTP_ENABLED' => 'true',
            ],
            default => [],
        };

        $environment = Env::getRepository();
        $previous = [];
        foreach ($variables as $flag => $value) {
            $previous[$flag] = $environment->get($flag);
            $environment->set($flag, $value);
        }

        try {
            return parent::createApplication();
        } finally {
            foreach ($previous as $flag => $value) {
                $value === null ? $environment->clear($flag) : $environment->set($flag, $value);
            }
        }
    }

    public function test_shared_totp_flags_do_not_allow_remote_local_mode_requests(): void
    {
        config([
            'app.debug' => false,
            'app.url' => 'http://localhost:19014',
            'auth.totp.enabled' => true,
        ]);

        $local = Request::create('http://localhost:19014', server: ['REMOTE_ADDR' => '127.0.0.1']);
        $remote = Request::create('http://localhost:19014', server: ['REMOTE_ADDR' => '192.0.2.1']);

        $this->assertTrue(TotpContext::canEnroll($local));
        $this->assertTrue(TotpContext::canRedeemBackupCode($local));
        $this->assertFalse(TotpContext::canEnroll($remote));
        $this->assertFalse(TotpContext::canRedeemBackupCode($remote));
    }

    public function test_dev_tls_totp_requires_trusted_gateway_and_secure_session_settings(): void
    {
        $origin = 'https://starter.localhost:19014';
        $this->app->instance('env', 'local');
        config([
            'app.url' => $origin,
            'app.debug' => false,
            'app.dev_tls_proxy' => 'web',
            'auth.totp.enabled' => true,
            'session.driver' => 'database',
            'session.secure' => true,
            'cache.default' => 'database',
        ]);
        $untrusted = Request::create('http://starter.localhost:19014', server: [
            'REMOTE_ADDR' => '192.0.2.1', 'HTTP_X_FORWARDED_PROTO' => 'https',
        ]);
        app(TrustDevelopmentTls::class)->handle($untrusted, fn () => response()->noContent());
        $this->assertFalse($untrusted->isSecure());
        $this->assertFalse(TotpContext::canEnroll($untrusted));

        $trusted = Request::create($origin, server: ['REMOTE_ADDR' => '192.0.2.1']);
        $this->assertFalse(TotpContext::canEnroll($trusted));
        $trusted->attributes->set(TrustDevelopmentTls::class, true);
        $this->assertTrue(TotpContext::canEnroll($trusted));
        config(['session.secure' => false]);
        $this->assertFalse(TotpContext::canEnroll($trusted));
    }

    public function test_native_enrollment_confirms_a_synthetic_authenticator_and_hides_credentials(): void
    {
        $this->assertFalse(config('auth.totp.enabled'));
        $this->assertFalse(Route::has('api.v1.account.totp.disable'));
        $this->assertTrue(Features::enabled(Features::twoFactorAuthentication()));

        $user = $this->createPortalAdmin(['email' => 'totp-proof@example.test']);

        app(EnableTwoFactorAuthentication::class)($user);
        $user->refresh();

        $this->assertFalse($user->hasEnabledTwoFactorAuthentication());
        $this->assertTrue(is_string($user->two_factor_secret) && is_string($user->two_factor_recovery_codes));
        $secret = Fortify::currentEncrypter()->decrypt($user->two_factor_secret);
        $codes = $user->recoveryCodes();

        $this->assertTrue($secret !== $user->two_factor_secret);
        $this->assertCount(8, $codes);
        $this->assertTrue(json_encode($codes) !== $user->two_factor_recovery_codes);
        $public = $user->toArray();
        $this->assertFalse(array_key_exists('two_factor_secret', $public));
        $this->assertFalse(array_key_exists('two_factor_recovery_codes', $public));
        $this->assertFalse(array_key_exists('two_factor_confirmed_at', $public));

        $code = (new Google2FA)->getCurrentOtp($secret);
        app(ConfirmTwoFactorAuthentication::class)($user, $code);
        $this->assertTrue($user->refresh()->hasEnabledTwoFactorAuthentication());

        app(GenerateNewRecoveryCodes::class)($user);
        $replacement = $user->refresh()->recoveryCodes();
        $this->assertCount(8, $replacement);
        $this->assertTrue(array_intersect($codes, $replacement) === []);

        app(DisableTwoFactorAuthentication::class)($user);
        $this->assertFalse($user->refresh()->hasEnabledTwoFactorAuthentication());
        $this->assertSame([], $user->recoveryCodes());
    }

    public function test_confirmed_synthetic_admin_completes_native_browser_challenge(): void
    {
        $this->assertTrue(config('auth.totp.enabled'));
        $this->assertTrue(Features::enabled(Features::twoFactorAuthentication()));
        $this->assertTrue(Route::has('api.v1.auth.totp.complete'));

        config([
            'app.debug' => false,
            'session.driver' => 'database',
            'session.secure' => true,
        ]);

        // Use a deterministic authenticator clock without changing the verifier or its cache.
        $authenticator = new class extends Google2FA
        {
            public int $step = 60_000_000;

            public function getTimestamp(): int
            {
                return $this->step;
            }
        };
        $this->app->instance(Google2FA::class, $authenticator);

        $password = 'disposable-totp-test-passphrase';
        $admin = $this->createPortalAdmin([
            'email' => 'totp-login@example.test',
            'password' => $password]);
        // Match the existing auth test harness so unit-test CSRF skipping is not active.
        $this->app->instance('env', 'local');
        $credentials = ['email' => $admin->email, 'password' => $password];
        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $signedIn = $this->browserCookies($this->browserAuth('POST', '/login', $guest, $credentials)
            ->assertOk()->assertExactJson(['two_factor' => false]));
        $this->browserAuth('GET', '/session', $signedIn)->assertJsonPath('data.totp_enrollment', 'available');

        $otherGuest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $otherSession = $this->browserCookies($this->browserAuth('POST', '/login', $otherGuest, $credentials)
            ->assertOk());
        $this->browserAuth('GET', '/session', $otherSession)->assertOk();

        $this->browserAuth('POST', '/account/totp-enrollment', $signedIn, ['password' => $password])->assertOk();
        $this->browserAuth('DELETE', '/account/totp-enrollment', $signedIn)->assertNoContent();
        $this->assertNull($admin->refresh()->two_factor_secret);

        $setup = $this->browserAuth('POST', '/account/totp-enrollment', $signedIn, ['password' => $password])
            ->assertOk()->assertJsonPath('data.expires_in', 300);
        $secret = $setup->json('data.secret');
        $this->assertTrue(is_string($secret) && $secret !== '');
        $this->assertFalse($admin->refresh()->hasEnabledTwoFactorAuthentication());
        $this->assertNull($admin->two_factor_secret);

        $proof = ['enrollment_id' => $setup->json('data.enrollment_id')];
        $activate = $proof + ['backup_codes_saved' => true];
        $this->browserAuth('POST', '/account/totp-enrollment/confirm', $signedIn, $activate)->assertConflict();
        $this->browserAuth('POST', '/account/totp-enrollment/verify', $otherSession, $proof + [
            'code' => $authenticator->getCurrentOtp($secret),
        ])->assertConflict();

        $codes = $this->browserAuth('POST', '/account/totp-enrollment/verify', $signedIn, $proof + [
            'code' => $authenticator->getCurrentOtp($secret),
        ])->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('Referrer-Policy', 'no-referrer')->assertJsonCount(8, 'data.codes')->json('data.codes');
        $this->assertNull($admin->refresh()->two_factor_secret);
        $this->assertNull($admin->two_factor_recovery_codes);
        $this->browserAuth('GET', '/session', $signedIn)->assertOk();
        $this->browserAuth('POST', '/account/totp-enrollment/confirm', $signedIn, $proof + [
            'backup_codes_saved' => false,
        ])->assertUnprocessable()->assertJsonValidationErrors('backup_codes_saved');

        $confirmed = $this->browserAuth('POST', '/account/totp-enrollment/confirm', $signedIn, $activate)->assertNoContent();
        $this->assertTrue($admin->refresh()->hasEnabledTwoFactorAuthentication());
        $this->assertSame(1, $admin->mfa_revision);
        $this->assertTrue(is_string($admin->two_factor_secret) && $admin->two_factor_secret !== $secret);
        $this->assertSame($codes, $admin->recoveryCodes());
        $this->assertNotNull($admin->getRememberToken());
        $this->browserAuth('POST', '/account/totp-enrollment/confirm', $signedIn, $activate)->assertStatus(419);
        $this->browserAuth('GET', '/session', $signedIn)->assertUnauthorized();
        $this->browserAuth('GET', '/session', $otherSession)->assertUnauthorized();

        $rotated = $this->browserCookies($confirmed);
        $this->assertNotSame($signedIn[config('session.cookie')], $rotated[config('session.cookie')]);
        $this->assertNotSame($signedIn['XSRF-TOKEN'], $rotated['XSRF-TOKEN']);
        $this->browserAuth('GET', '/session', $rotated)->assertOk()->assertJsonPath('data.totp_enrollment', 'enrolled');
        $this->browserAuth('POST', '/logout', $rotated, expectedAccount: $admin->public_id)->assertNoContent();

        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        config(['session.expire_on_close' => false]);
        $login = $this->browserAuth('POST', '/login', $guest, $credentials + ['remember' => true])
            ->assertOk()->assertExactJson(['two_factor' => true, 'recovery_code_available' => true]);
        $this->assertSame(0, $login->getCookie(config('session.cookie'))->getExpiresTime());
        $pending = $this->browserCookies($login);

        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized();

        $priorRememberToken = $admin->refresh()->getRememberToken();
        $knownLogin = now()->subHour()->startOfSecond();
        $admin->newQuery()->whereKey($admin->id)->toBase()->update(['last_login_at' => $knownLogin]);

        // Enrollment and login consume different standard TOTP time steps.
        $authenticator->step += 2;
        $challenge = $this->browserAuth('POST', '/two-factor-challenge', $pending, [
            'code' => $authenticator->getCurrentOtp($secret),
        ])->assertNoContent();
        $this->assertGreaterThan(now()->timestamp, $challenge->getCookie(config('session.cookie'))->getExpiresTime());
        $this->assertSame($priorRememberToken, $admin->refresh()->getRememberToken());
        $this->assertGreaterThan($knownLogin, $admin->last_login_at);
        $this->assertCount(2, $this->browserCookies($challenge));
        $signedIn = $this->browserCookies($challenge);
        $this->assertTrue(
            $login->getCookie(config('session.cookie'))->getValue() !== $challenge->getCookie(config('session.cookie'))->getValue(),
            'Successful verification must issue a different browser session cookie.',
        );
        $this->browserAuth('GET', '/session', $signedIn)->assertJson(['data' => [
            'id' => $admin->public_id,
            'name' => $admin->name,
            'email' => $admin->email,
            'active_team_name' => 'Default team',
            'totp_enrollment' => 'enrolled',
            'totp_backup_codes' => true,
        ]])->assertJsonPath('data.navigation.users', true);
        $this->browserAuth('POST', '/logout', $signedIn, expectedAccount: $admin->public_id)->assertNoContent();
    }

    public function test_self_service_disable_requires_current_password_in_an_authenticated_session(): void
    {
        $this->app->instance('env', 'local');
        config(['app.debug' => false, 'session.driver' => 'database', 'session.secure' => true, 'cache.default' => 'database']);
        $authenticator = new class extends Google2FA
        {
            public int $step = 60_000_000;

            public function getTimestamp(): int
            {
                return $this->step;
            }
        };
        $this->app->instance(Google2FA::class, $authenticator);
        $password = 'disposable-disable-proof-passphrase';
        $admin = $this->createPortalAdmin(['email' => 'totp-disable@example.test', 'password' => $password]);
        app(EnableTwoFactorAuthentication::class)($admin);
        $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
        $admin->forceFill(['two_factor_confirmed_at' => now()])->save();
        $credentials = ['email' => $admin->email, 'password' => $password];
        $signIn = function () use ($credentials, $authenticator, $secret): array {
            $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
            $challenge = $this->browserCookies($this->browserAuth('POST', '/login', $guest, $credentials)
                ->assertOk()->assertJsonPath('two_factor', true));
            $authenticator->step += 2;

            return $this->browserCookies($this->browserAuth('POST', '/two-factor-challenge', $challenge, [
                'code' => $authenticator->getCurrentOtp($secret),
            ])->assertNoContent());
        };

        $other = $signIn();
        $current = $signIn();
        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $this->browserAuth('DELETE', '/account/totp', $guest, ['password' => $password])->assertUnauthorized();
        $this->browserAuth('DELETE', '/account/totp', $current, [])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->browserAuth('DELETE', '/account/totp', $current, [
            'password' => 'incorrect-password',
        ])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->assertTrue($admin->refresh()->hasEnabledTwoFactorAuthentication());

        $rotated = $this->browserCookies($this->browserAuth('DELETE', '/account/totp', $current, [
            'password' => $password,
        ])->assertNoContent());
        $this->assertNotSame($current['XSRF-TOKEN'], $rotated['XSRF-TOKEN']);
        $this->browserAuth('GET', '/session', $current)->assertUnauthorized();
        $this->browserAuth('GET', '/session', $other)->assertUnauthorized();
        $this->browserAuth('GET', '/session', $rotated)->assertOk()->assertJsonPath('data.totp_enrollment', 'available')
            ->assertJsonMissingPath('data.totp_backup_codes');
        $this->assertNull($admin->refresh()->two_factor_secret);
        $this->assertNull($admin->two_factor_confirmed_at);
        $this->assertNull($admin->two_factor_recovery_codes);
        $this->assertNotEmpty($admin->getRememberToken());
        $this->assertSame(1, $admin->mfa_revision);
        $this->assertSame(1, DB::table('audit_log')->where('event', 'account_two_factor_disabled')
            ->where('causer_id', $admin->id)->where('subject_id', $admin->id)->whereNull('properties')->count());

        // A replacement is valid only for the revision returned by its credential transaction.
        DB::table('users')->where('id', $admin->id)->increment('mfa_revision');
        $this->browserAuth('GET', '/session', $rotated)->assertUnauthorized();

        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $this->browserAuth('POST', '/login', $guest, $credentials)->assertOk()->assertExactJson(['two_factor' => false]);
    }

    public function test_password_confirmed_factor_methods_share_one_account_attempt_budget(): void
    {
        $this->app->instance('env', 'local');
        config(['app.debug' => false, 'session.driver' => 'database', 'session.secure' => true, 'cache.default' => 'database']);
        $password = 'synthetic-factor-test-password';
        $user = $this->createPortalAdmin(['password' => $password]);
        app(EnableTwoFactorAuthentication::class)($user);
        $secret = Fortify::currentEncrypter()->decrypt($user->refresh()->two_factor_secret);
        $user->forceFill(['two_factor_confirmed_at' => now()])->save();
        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $pending = $this->browserCookies($this->browserAuth('POST', '/login', $guest, [
            'email' => $user->email, 'password' => $password,
        ])->assertOk()->assertJsonPath('two_factor', true));

        $this->browserAuth('POST', '/two-factor-challenge', $pending, [])->assertUnprocessable();
        $this->browserAuth('POST', '/two-factor-recovery', $pending, [])->assertUnprocessable();
        $this->browserAuth('POST', '/two-factor-challenge', $pending, [])->assertUnprocessable();
        $this->browserAuth('POST', '/two-factor-recovery', $pending, [])->assertUnprocessable();
        $this->browserAuth('POST', '/two-factor-challenge', $pending, [])->assertUnprocessable();
        $this->browserAuth('POST', '/two-factor-recovery', $pending, [])
            ->assertTooManyRequests()->assertHeader('Retry-After');

        $this->travel(61)->seconds();
        $authenticated = $this->browserCookies($this->browserAuth('POST', '/two-factor-challenge', $pending, [
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertNoContent());
        $this->browserAuth('GET', '/session', $authenticated)->assertOk()->assertJsonPath('data.id', $user->public_id);
    }

    public function test_confirmed_factor_remains_required_when_enrollment_is_off(): void
    {
        $this->assertFalse(config('auth.totp.enabled'));
        $this->assertTrue(Route::has('api.v1.auth.totp.complete'));
        $this->assertTrue(Route::has('api.v1.auth.totp.redeem'));
        $this->assertFalse(Route::has('api.v1.account.totp.start'));

        config(['app.debug' => false, 'session.driver' => 'database', 'session.secure' => true]);
        $password = 'synthetic-existing-admin-passphrase';
        $admin = $this->createPortalAdmin(['password' => $password]);
        app(EnableTwoFactorAuthentication::class)($admin);
        $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
        $admin->forceFill(['two_factor_confirmed_at' => now(), 'two_factor_recovery_codes' => null, 'username' => 'existing-admin'])->save();

        // Use the real same-origin cookie/CSRF flow with no new enrollment.
        $this->app->instance('env', 'local');
        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $pending = $this->browserCookies($this->browserAuth('POST', '/login', $guest, [
            'username' => 'Existing-Admin',
            'password' => $password,
        ])->assertExactJson(['two_factor' => true]));
        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized();
        $authenticated = $this->browserCookies($this->browserAuth('POST', '/two-factor-challenge', $pending, [
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertNoContent());
        $this->browserAuth('GET', '/session', $authenticated)->assertOk()->assertJsonPath('data.id', $admin->public_id);
        $this->browserAuth('POST', '/logout', $authenticated, expectedAccount: $admin->public_id)->assertNoContent();
    }

    public function test_browser_session_reports_only_live_challenge_and_can_cancel_it(): void
    {
        config(['app.debug' => false, 'session.driver' => 'database', 'session.secure' => true]);
        $password = 'Synthetic pending authenticator password';
        $admin = $this->createPortalAdmin(['password' => $password]);
        app(EnableTwoFactorAuthentication::class)($admin);
        $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
        $admin->forceFill(['two_factor_confirmed_at' => now()])->save();
        $this->app->instance('env', 'local');
        $challenge = function () use ($admin, $password): array {
            $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());

            return $this->browserCookies($this->browserAuth('POST', '/login', $guest, [
                'email' => $admin->email, 'password' => $password,
            ])->assertOk());
        };

        $this->browserAuth('GET', '/session')->assertUnauthorized()->assertJsonMissingPath('two_factor');
        $pending = $challenge();
        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized()->assertExactJson([
            'two_factor' => true, 'recovery_code_available' => true,
        ]);
        $this->browserAuth('GET', '/account/preferences', $pending)->assertUnauthorized();
        $this->browserAuth('POST', '/two-factor-challenge/cancel', $pending)->assertNoContent();
        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized()->assertJsonMissingPath('two_factor');

        $pending = $challenge();
        $this->travel(TotpContext::LIFETIME)->seconds();
        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized()->assertJsonMissingPath('two_factor');
        $this->browserAuth('POST', '/two-factor-challenge/cancel', $pending)->assertNoContent();

        $pending = $challenge();
        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized()->assertJsonPath('two_factor', true);
        $signedIn = $this->browserCookies($this->browserAuth('POST', '/two-factor-challenge', $pending, [
            'code' => (new Google2FA)->getCurrentOtp($secret),
        ])->assertNoContent());
        $this->browserAuth('GET', '/session', $signedIn)->assertOk()->assertJsonPath('data.id', $admin->public_id)->assertJsonMissingPath('two_factor');

        // A real authenticated session must win over any challenge metadata remaining in that session.
        $this->actingAs($admin)->withSession(['login.id' => $admin->id, 'auth.totp' => [
            'expires_at' => now()->timestamp + TotpContext::LIFETIME,
            'fingerprint' => TotpContext::fingerprint($admin->refresh()),
        ]])->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.id', $admin->public_id)->assertJsonMissingPath('two_factor');
    }

    public function test_pending_challenge_respects_native_rehash_and_requires_a_fresh_password_after_rotation(): void
    {
        config([
            'app.debug' => false, 'session.driver' => 'database', 'session.secure' => true,
            'hashing.driver' => 'bcrypt', 'hashing.bcrypt.rounds' => 5,
        ]);
        $oldPassword = 'Synthetic existing admin passphrase';
        $newPassword = 'Synthetic updated admin passphrase';
        $admin = $this->createPortalAdmin(['password' => password_hash($oldPassword, PASSWORD_BCRYPT, ['cost' => 4])]);
        app(EnableTwoFactorAuthentication::class)($admin);
        $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
        $admin->forceFill(['two_factor_confirmed_at' => now(), 'two_factor_recovery_codes' => null])->save();
        $this->app->instance('env', 'local');

        $passwordStep = function (string $password) use ($admin): array {
            $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());

            return $this->browserCookies($this->browserAuth('POST', '/login', $guest, [
                'email' => $admin->email, 'password' => $password,
            ])->assertExactJson(['two_factor' => true]));
        };

        $pending = $passwordStep($oldPassword);
        $this->assertSame(5, password_get_info($admin->refresh()->getAuthPassword())['options']['cost']);
        app(ChangePassword::class)($admin->id, $oldPassword, $newPassword);

        $otp = (new Google2FA)->getCurrentOtp($secret);
        $this->browserAuth('POST', '/two-factor-challenge', $pending, ['code' => $otp])->assertUnauthorized();
        $fresh = $passwordStep($newPassword);
        $signedIn = $this->browserCookies(
            $this->browserAuth('POST', '/two-factor-challenge', $fresh, ['code' => $otp])->assertNoContent(),
        );
        $this->browserAuth('GET', '/session', $signedIn)->assertOk()->assertJsonPath('data.id', $admin->public_id);
    }

    public function test_local_backup_code_rotation_and_password_then_recovery_sign_in(): void
    {
        $this->assertTrue(config('auth.totp.enabled'));
        $this->exerciseBackupCodes(false);
    }

    public function test_deployment_can_enroll_rotate_and_recover_with_explicit_opt_ins(): void
    {
        $this->assertTrue(config('auth.totp.enabled'));
        $this->assertTrue(Route::has('api.v1.account.totp.start'));
        $this->assertTrue(Route::has('api.v1.auth.totp.redeem'));
        $this->exerciseBackupCodes(true);
    }

    private function exerciseBackupCodes(bool $deployed): void
    {
        config(['app.url' => $deployed ? 'https://totp.example.test' : 'https://127.0.0.1',
            'app.debug' => false, 'session.driver' => 'database', 'session.secure' => true,
            'cache.default' => 'database']);
        $authenticator = new class extends Google2FA
        {
            public int $step = 60_000_000;

            public function getTimestamp(): int
            {
                return $this->step;
            }
        };
        $this->app->instance(Google2FA::class, $authenticator);
        $password = 'synthetic-backup-code-http-passphrase';
        $admin = $this->createPortalAdmin(['password' => $password]);
        $this->app->instance('env', $deployed ? 'production' : 'local');
        if ($deployed) {
            $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
            $initial = $this->browserCookies($this->browserAuth('POST', '/login', $guest, [
                'email' => $admin->email, 'password' => $password,
            ])->assertOk());
            config(['auth.totp.enabled' => false]);
            $this->browserAuth('GET', '/session', $initial)->assertJsonMissingPath('data.totp_enrollment');
            $this->browserAuth('POST', '/account/totp-enrollment', $initial, ['password' => $password])->assertNotFound();

            config(['auth.totp.enabled' => true, 'session.secure' => false]);
            $this->browserAuth('POST', '/account/totp-enrollment', $initial, ['password' => $password])->assertNotFound();
            config(['session.secure' => true]);
            $enrollment = $this->browserAuth('POST', '/account/totp-enrollment', $initial, ['password' => $password])->assertOk();
            $secret = $enrollment->json('data.secret');
            $proof = ['enrollment_id' => $enrollment->json('data.enrollment_id')];
            $this->browserAuth('POST', '/account/totp-enrollment/verify', $initial, $proof + [
                'code' => $authenticator->getCurrentOtp($secret),
            ])->assertOk()->assertJsonCount(8, 'data.codes');
            $this->browserAuth('POST', '/account/totp-enrollment/confirm', $initial, $proof + [
                'backup_codes_saved' => true,
            ])->assertNoContent();
            $this->browserAuth('GET', '/session', $initial)->assertUnauthorized();
            $authenticator->step += 2;
        } else {
            app(EnableTwoFactorAuthentication::class)($admin);
            $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
            $admin->forceFill(['two_factor_confirmed_at' => now()])->save();
        }

        config(['session.expire_on_close' => false]);
        $passwordStep = function (bool $codesAvailable = true, bool $remember = false) use ($admin, $password): array {
            $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
            $login = $this->browserAuth('POST', '/login', $guest, [
                'email' => $admin->email, 'password' => $password, 'remember' => $remember,
            ])->assertExactJson(['two_factor' => true] + ($codesAvailable ? ['recovery_code_available' => true] : []));
            $this->assertSame(0, $login->getCookie(config('session.cookie'))->getExpiresTime());

            return $this->browserCookies($login);
        };

        $signedIn = $this->browserCookies($this->browserAuth('POST', '/two-factor-challenge', $passwordStep(), [
            'code' => $authenticator->getCurrentOtp($secret),
        ])->assertNoContent());
        $priorCodes = $admin->refresh()->recoveryCodes();
        $this->browserAuth('POST', '/account/totp-recovery-codes', $signedIn, [
            'password' => 'incorrect synthetic password',
        ])->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->assertSame($priorCodes, $admin->refresh()->recoveryCodes());
        $rotated = $this->browserAuth('POST', '/account/totp-recovery-codes', $signedIn, [
            'password' => $password,
        ])->assertOk()->assertHeader('Referrer-Policy', 'no-referrer')->assertJsonCount(8, 'data.codes');
        $code = $rotated->json('data.codes.0');
        $this->browserAuth('POST', '/logout', $signedIn, expectedAccount: $admin->public_id)->assertNoContent();

        $pending = $passwordStep(remember: true);
        $this->browserAuth('GET', '/session', $pending)->assertUnauthorized();
        $this->browserAuth('POST', '/two-factor-recovery', $pending, ['recovery_code' => $priorCodes[0]])->assertUnprocessable();
        $redeemed = $this->browserAuth('POST', '/two-factor-recovery', $pending, ['recovery_code' => $code])
            ->assertNoContent();
        $this->assertGreaterThan(now()->timestamp, $redeemed->getCookie(config('session.cookie'))->getExpiresTime());
        $authenticated = $this->browserCookies($redeemed);
        $this->assertCount(2, $authenticated);
        $this->assertTrue($authenticated[config('session.cookie')] !== $pending[config('session.cookie')]);
        $this->browserAuth('GET', '/session', $authenticated)->assertOk()->assertJsonPath('data.id', $admin->public_id)
            ->assertJsonPath('data.totp_backup_codes', true);
        $this->assertCount(7, $admin->refresh()->recoveryCodes());
        $this->browserAuth('POST', '/logout', $authenticated, expectedAccount: $admin->public_id)->assertNoContent();

        // Pausing self-service must not strand an already enrolled user.
        config(['auth.totp.enabled' => false]);
        $anotherCode = $rotated->json('data.codes.1');
        $signedInAfterPause = $this->browserCookies($this->browserAuth('POST', '/two-factor-recovery', $passwordStep(), [
            'recovery_code' => $anotherCode,
        ])->assertNoContent());
        $this->browserAuth('GET', '/session', $signedInAfterPause)->assertOk()
            ->assertJsonPath('data.id', $admin->public_id)
            ->assertJsonMissingPath('data.totp_backup_codes');
        $this->browserAuth('POST', '/account/totp-recovery-codes', $signedInAfterPause, [
            'password' => $password,
        ])->assertNotFound();
        $this->assertCount(6, $admin->refresh()->recoveryCodes());
    }

    public function test_verified_setup_cannot_be_activated_from_replaced_or_expired_attempt(): void
    {
        config(['app.debug' => false, 'session.driver' => 'database', 'session.secure' => true]);
        $this->app->instance('env', 'local');
        $password = 'disposable-expiry-test-passphrase';
        $account = $this->createPortalAdmin(['password' => $password]);
        $guest = $this->browserCookies($this->browserAuth('GET', '/csrf')->assertNoContent());
        $browser = $this->browserCookies($this->browserAuth('POST', '/login', $guest, [
            'email' => $account->email, 'password' => $password,
        ])->assertOk());
        $start = ['password' => $password];
        $old = $this->browserAuth('POST', '/account/totp-enrollment', $browser, $start)
            ->assertOk()->json('data.enrollment_id');
        $current = $this->browserAuth('POST', '/account/totp-enrollment', $browser, $start)->assertOk()->json('data');
        $this->browserAuth('DELETE', '/account/totp-enrollment', $browser, ['enrollment_id' => $old])->assertNoContent();

        $verify = ['code' => (new Google2FA)->getCurrentOtp($current['secret'])];
        $currentProof = ['enrollment_id' => $current['enrollment_id']];
        $this->browserAuth('POST', '/account/totp-enrollment/verify', $browser, ['enrollment_id' => $old] + $verify)->assertConflict();
        $this->browserAuth('POST', '/account/totp-enrollment/verify', $browser, $currentProof + $verify)->assertOk();
        $this->browserAuth('POST', '/account/totp-enrollment/verify', $browser, $currentProof + $verify)->assertConflict();
        $this->browserAuth('POST', '/account/totp-enrollment/confirm', $browser, [
            'enrollment_id' => $old, 'backup_codes_saved' => true,
        ])->assertConflict();

        $this->travel(6)->minutes();
        $this->browserAuth('POST', '/account/totp-enrollment/confirm', $browser, $currentProof + [
            'backup_codes_saved' => true,
        ])->assertConflict();
        $this->assertNull($account->refresh()->two_factor_secret);
        $this->assertSame([], $account->recoveryCodes());
    }

    private function browserAuth(string $method, string $path, array $cookies = [], array $body = [], ?string $expectedAccount = null): TestResponse
    {
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $route->flushController();
        }
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');

        $headers = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json', 'HTTP_SEC_FETCH_SITE' => 'same-origin'];
        if ($method !== 'GET') {
            $headers['HTTP_X_XSRF_TOKEN'] = $cookies['XSRF-TOKEN'];
        }

        if ($expectedAccount !== null) {
            $headers['HTTP_X_EXPECTED_ACCOUNT'] = $expectedAccount;
        }

        $apiPath = str_starts_with($path, '/account/') ? $path : '/auth'.$path;

        $origin = config('app.url');

        return $this->call($method, $origin.'/api/v1'.$apiPath, [],
            $cookies, [], $headers, json_encode($body, JSON_THROW_ON_ERROR))
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    private function browserCookies(TestResponse $response): array
    {
        return [
            config('session.cookie') => $response->getCookie(config('session.cookie'), false)->getValue(),
            'XSRF-TOKEN' => $response->getCookie('XSRF-TOKEN', false)->getValue(),
        ];
    }
}
