<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Jobs\Auth\DeliverPasswordRecovery;
use App\Platform\Auth\RecoveryAvailability;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Mail\Mailer;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mime\RawMessage;
use Tests\TestCase;

class PasswordRecoveryTest extends TestCase
{
    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';

        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $app['config']->set([
                'auth.recovery.enabled' => true,
                'app.url' => 'https://recovery.example.test',
                'app.debug' => false,
                'session.secure' => true,
                'mail.default' => 'smtp',
                'mail.mailers.smtp' => ['transport' => 'smtp', 'host' => 'mail.example.test', 'port' => 587],
            ]);
            $app['config']->set('portal.prefix', 'qa-portal');
            $app['config']->set('auth.totp.enabled', false);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_email_recovery_resets_password_without_disabling_confirmed_totp(): void
    {
        $directory = sys_get_temp_dir().'/recovery-test-'.Str::random(16);
        mkdir($directory, 0700);
        mkdir($directory.'/logs', 0700);
        $database = $directory.'/disposable.sqlite';
        touch($database);

        try {
            $this->app->instance('env', 'local');
            $this->app->useStoragePath($directory);
            config([
                'app.url' => 'https://recovery.example.test',
                'app.debug' => false,
                'database.default' => 'sqlite',
                'database.connections.sqlite.database' => $database,
                'session.driver' => 'database',
                'session.connection' => 'sqlite',
            ]);
            $this->assertSame(0, Artisan::call('migrate', ['--force' => true]));
            $transport = new ArrayTransport;
            Mail::mailer('smtp')->setSymfonyTransport($transport);

            $currentPassword = 'Previous recovery test password';
            $admin = $this->createPortalAdmin(['email' => 'preview-admin@example.test', 'password' => $currentPassword]);
            $admin->setRememberToken('existing-remember-token');
            $admin->saveOrFail();
            DB::table('sessions')->insert([
                'id' => 'existing-user-session', 'user_id' => $admin->id, 'payload' => '',
                'last_activity' => now()->timestamp,
            ]);
            $authenticator = new class extends Google2FA
            {
                public int $step = 60_000_000;

                public function getTimestamp(): int
                {
                    return $this->step;
                }
            };
            $this->app->instance(Google2FA::class, $authenticator);
            app(EnableTwoFactorAuthentication::class)($admin);
            $secret = Fortify::currentEncrypter()->decrypt($admin->refresh()->two_factor_secret);
            app(ConfirmTwoFactorAuthentication::class)($admin, $authenticator->getCurrentOtp($secret));
            $factorBefore = $admin->refresh()->only(['two_factor_secret', 'two_factor_recovery_codes']);
            $confirmedBefore = $admin->two_factor_confirmed_at;
            $this->assertTrue($admin->hasEnabledTwoFactorAuthentication());
            $this->assertFalse(config('auth.totp.enabled'));

            $this->guestRequest('GET', '/forgot-password')->assertNotFound();
            $this->guestRequest('GET', '/api/v1/auth/capabilities')
                ->assertOk()->assertJsonPath('data.password_recovery', 'email')
                ->assertJsonPath('data.portal_prefix', 'qa-portal');

            $bootstrap = $this->guestRequest('GET', '/api/v1/auth/csrf')->assertNoContent();
            $cookies = [
                config('session.cookie') => $bootstrap->getCookie(config('session.cookie'), false)->getValue(),
                'XSRF-TOKEN' => $bootstrap->getCookie('XSRF-TOKEN', false)->getValue(),
            ];

            $issued = $this->guestRequest('POST', '/api/v1/auth/forgot-password', $cookies, ['email' => $admin->email]);
            $issued->assertAccepted()->assertHeader('Cache-Control', 'no-store, private')
                ->assertHeader('Referrer-Policy', 'no-referrer');

            $this->assertDatabaseEmpty('password_reset_tokens');
            $this->workOneRecoveryJob();
            $mail = $transport->messages()->sole()->getOriginalMessage()->getTextBody();
            $this->assertSame(1, preg_match('~https://recovery\.example\.test/qa-portal/reset-password#([^\s]+)~', $mail, $matches));
            parse_str($matches[1], $link);
            $this->assertTrue(($link['email'] ?? null) === $admin->email);
            $this->assertTrue(isset($link['token']));
            $this->assertTrue(! str_contains($issued->getContent(), $link['token']));

            $hash = $admin->password;
            $replay = ['password' => $currentPassword, 'password_confirmation' => $currentPassword];
            $this->guestRequest('POST', '/api/v1/auth/reset-password', $cookies, array_replace($link, ['token' => str_repeat('0', 64)]) + $replay)
                ->assertUnprocessable()->assertJsonMissingPath('errors.password')->assertJsonMissingPath('errors.password_reused');
            $this->guestRequest('POST', '/api/v1/auth/reset-password', $cookies, $link + $replay)
                ->assertUnprocessable()->assertJsonPath('errors.password_reused.0', 'Choose a password different from your current password.');
            $this->assertSame($hash, $admin->refresh()->password);
            $this->assertSame('existing-remember-token', $admin->getRememberToken());
            $this->assertDatabaseHas('sessions', ['id' => 'existing-user-session']);
            $this->assertDatabaseHas('password_reset_tokens', ['email' => $admin->email]);

            $ordinaryPassword = str_repeat('r', 7);
            $this->guestRequest('POST', '/api/v1/auth/reset-password', $cookies, $link + [
                'password' => $ordinaryPassword,
                'password_confirmation' => $ordinaryPassword,
            ])->assertUnprocessable()->assertJsonValidationErrors(['password']);

            $password = str_repeat('r', 8);
            $this->guestRequest('POST', '/api/v1/auth/reset-password', $cookies, $link + [
                'password' => $password,
                'password_confirmation' => $password,
            ])->assertNoContent()->assertHeader('Referrer-Policy', 'no-referrer');

            $admin->refresh();
            $this->assertTrue(Hash::check($password, $admin->password));
            $this->assertDatabaseMissing('password_reset_tokens', ['email' => $admin->email]);
            $this->assertDatabaseMissing('sessions', ['id' => 'existing-user-session']);
            $this->assertTrue($admin->only(['two_factor_secret', 'two_factor_recovery_codes']) === $factorBefore);
            $this->assertTrue($confirmedBefore->eq($admin->two_factor_confirmed_at));

            $this->guestRequest('GET', '/api/v1/auth/session', $cookies)->assertUnauthorized();
            $challenged = $this->guestRequest('POST', '/api/v1/auth/login', $cookies, [
                'email' => $admin->email,
                'password' => $password,
            ])->assertOk()->assertJsonPath('two_factor', true);
            $challengeCookies = [
                config('session.cookie') => $challenged->getCookie(config('session.cookie'), false)->getValue(),
                'XSRF-TOKEN' => $challenged->getCookie('XSRF-TOKEN', false)->getValue(),
            ];
            $this->guestRequest('GET', '/api/v1/auth/session', $challengeCookies)->assertUnauthorized();
            $authenticator->step += 2;
            $verified = $this->guestRequest('POST', '/api/v1/auth/two-factor-challenge', $challengeCookies, [
                'code' => $authenticator->getCurrentOtp($secret),
            ])->assertNoContent();
            $this->guestRequest('GET', '/api/v1/auth/session', [
                config('session.cookie') => $verified->getCookie(config('session.cookie'), false)->getValue(),
                'XSRF-TOKEN' => $verified->getCookie('XSRF-TOKEN', false)->getValue(),
            ])->assertOk();
        } finally {
            File::deleteDirectory($directory);
        }
    }

    public function test_registered_recovery_routes_still_fail_closed_when_disabled_or_on_http(): void
    {
        config(['auth.recovery.enabled' => false]);
        $this->guestRequest('GET', '/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.password_recovery', 'off');
        $this->guestRequest('POST', '/api/v1/auth/forgot-password')->assertNotFound();

        config(['auth.recovery.enabled' => true]);
        $this->requestAt('http://recovery.example.test', 'GET', '/api/v1/auth/capabilities')
            ->assertOk()->assertJsonPath('data.password_recovery', 'off');
        $this->requestAt('http://recovery.example.test', 'POST', '/api/v1/auth/forgot-password')->assertNotFound();
    }

    public function test_configured_recovery_checks_the_effective_transport_before_enabling_mail(): void
    {
        $name = 'trusted-recovery';
        $resolve = fn () => RecoveryAvailability::deliveryMailer();

        config([
            'mail.default' => $name,
            'mail.mailers.'.$name => ['transport' => 'smtp', 'host' => 'mail.example.test', 'port' => 587],
        ]);
        $this->assertSame($name, $resolve());

        config(['mail.mailers.'.$name.'.url' => 'log://localhost']);
        $this->assertNull($resolve());

        config(['mail.mailers.'.$name.'.url' => 'smtp://mail.example.test:587']);
        $this->assertSame($name, $resolve());
    }

    public function test_configured_recovery_disallows_a_legacy_global_mailer_override(): void
    {
        config([
            'mail.default' => 'trusted-recovery',
            'mail.mailers.trusted-recovery' => ['transport' => 'smtp', 'host' => 'mail.example.test', 'port' => 587],
            'mail.driver' => 'smtp',
            'mail.transport' => 'smtp',
        ]);

        $this->assertNull(RecoveryAvailability::deliveryMailer());
    }

    public function test_configured_https_login_entry_requests_and_redeems_using_named_fake_mailer(): void
    {
        $directory = sys_get_temp_dir().'/configured-recovery-'.Str::random(16);
        mkdir($directory, 0700);
        mkdir($directory.'/logs', 0700);
        $database = $directory.'/disposable.sqlite';
        touch($database);
        $origin = 'https://recovery.example.test';

        try {
            $this->app->instance('env', 'production');
            $this->app->useStoragePath($directory);
            config([
                'app.url' => $origin,
                'app.debug' => false,
                'auth.recovery.enabled' => true,
                'mail.default' => 'trusted-recovery',
                'mail.mailers.trusted-recovery' => ['transport' => 'smtp', 'host' => 'mail.example.test', 'port' => 587],
                'database.connections.sqlite.database' => $database,
                'session.driver' => 'database',
                'session.secure' => true,
            ]);
            $this->assertSame(0, Artisan::call('migrate', ['--force' => true]));
            $fixture = $this->createPortalAdmin(['email' => 'owner@example.invalid']);
            $transport = new ArrayTransport;
            $fake = new Mailer('trusted-recovery', app('view'), $transport);
            $fake->alwaysFrom('no-reply@example.invalid', 'Synthetic recovery QA');
            Mail::shouldReceive('mailer')->twice()->with('trusted-recovery')->andReturn($fake);

            $this->requestAt($origin, 'GET', '/api/v1/auth/capabilities')->assertOk()
                ->assertJsonPath('data.password_recovery', 'email');
            foreach (['http://recovery.example.test', 'https://another.example.test'] as $unavailableOrigin) {
                $this->requestAt($unavailableOrigin, 'GET', '/api/v1/auth/capabilities')->assertOk()
                    ->assertJsonPath('data.password_recovery', 'off');
            }

            $bootstrap = $this->requestAt($origin, 'GET', '/api/v1/auth/csrf')->assertNoContent();
            $csrf = $bootstrap->getCookie('XSRF-TOKEN', false);
            $this->assertTrue($csrf->isSecure());
            $cookies = [
                config('session.cookie') => $bootstrap->getCookie(config('session.cookie'), false)->getValue(),
                'XSRF-TOKEN' => $csrf->getValue(),
            ];

            $issued = $this->requestAt($origin, 'POST', '/api/v1/auth/forgot-password', $cookies, ['email' => $fixture->email])
                ->assertAccepted()->assertHeader('Referrer-Policy', 'no-referrer')
                ->assertHeader('Cache-Control', 'no-store, private');
            $unknown = $this->requestAt($origin, 'POST', '/api/v1/auth/forgot-password', $cookies, ['email' => 'unknown@example.invalid'])
                ->assertAccepted();
            $this->assertSame($issued->json(), $unknown->json());
            $this->assertCount(0, $transport->messages());
            $this->assertDatabaseCount('password_reset_tokens', 0);

            $queued = DB::table('jobs')->orderBy('id')->get();
            $this->assertCount(2, $queued);
            foreach ($queued as $row) {
                $this->assertSame(DeliverPasswordRecovery::QUEUE, $row->queue);
                $payload = json_decode($row->payload, true, flags: JSON_THROW_ON_ERROR);
                $this->assertSame(DeliverPasswordRecovery::class, $payload['displayName']);
                $this->assertTrue(! str_contains($row->payload, $fixture->email));
                $this->assertTrue(! str_contains($row->payload, 'unknown@example.invalid'));
                $this->assertTrue(! str_contains($row->payload, '#token='));
            }
            $this->workOneRecoveryJob();
            $this->workOneRecoveryJob();
            $this->assertDatabaseCount('jobs', 0);
            $this->assertDatabaseCount('failed_jobs', 0);
            $this->assertCount(1, $transport->messages());

            $message = $transport->messages()->sole()->getOriginalMessage();
            $this->assertTrue($message->getTo()[0]->getAddress() === $fixture->email);
            $this->assertSame(1, preg_match('~https://recovery\.example\.test/qa-portal/reset-password#([^\s]+)~', $message->getTextBody(), $matches));
            parse_str($matches[1], $link);
            $this->assertTrue(($link['email'] ?? null) === $fixture->email && isset($link['token']));
            $this->assertTrue(! str_contains($issued->getContent(), $link['token']));

            $password = 'Synthetic configured recovery password';
            $this->requestAt($origin, 'POST', '/api/v1/auth/reset-password', $cookies, $link + [
                'password' => $password,
                'password_confirmation' => $password,
            ])->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
            $this->assertTrue(Hash::check($password, $fixture->fresh()->password));
            $this->requestAt($origin, 'GET', '/api/v1/auth/session', $cookies)->assertUnauthorized();
            $this->requestAt($origin, 'POST', '/api/v1/auth/login', $cookies, [
                'email' => $fixture->email,
                'password' => $password,
            ])->assertOk()->assertJsonPath('two_factor', false);

            $expiry = now()->subSecond()->timestamp;
            Bus::dispatch((new DeliverPasswordRecovery($fixture->email, $expiry))
                ->onConnection('database')->onQueue(DeliverPasswordRecovery::QUEUE));
            $this->workOneRecoveryJob();

            Bus::dispatch((new DeliverPasswordRecovery($fixture->email, now()->addMinute()->timestamp))
                ->onConnection('database')->onQueue(DeliverPasswordRecovery::QUEUE));
            config(['auth.recovery.enabled' => false]);
            $this->workOneRecoveryJob();

            $this->assertDatabaseCount('jobs', 0);
            $this->assertDatabaseCount('failed_jobs', 0);
            $this->assertDatabaseCount('password_reset_tokens', 0);
            $this->assertCount(1, $transport->messages());

            config(['auth.recovery.enabled' => true]);
            $fake->setSymfonyTransport(new class extends ArrayTransport
            {
                public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
                {
                    throw new RuntimeException('Synthetic sensitive mail provider failure.');
                }
            });
            Log::spy();
            $requestId = '0123456789abcdef0123456789abcdef';
            $fresh = $this->requestAt($origin, 'GET', '/api/v1/auth/csrf')->assertNoContent();
            $guest = [
                config('session.cookie') => $fresh->getCookie(config('session.cookie'), false)->getValue(),
                'XSRF-TOKEN' => $fresh->getCookie('XSRF-TOKEN', false)->getValue(),
            ];
            $this->requestAt($origin, 'POST', '/api/v1/auth/forgot-password', $guest, ['email' => $fixture->email], [
                'PORTAL_REQUEST_ID' => $requestId,
                'HTTP_X_REQUEST_ID' => 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            ])->assertAccepted()->assertExactJson($issued->json());
            $this->workOneRecoveryJob();
            Log::shouldHaveReceived('log')->with('warning', 'account.recovery.delivery', [
                'request_id' => $requestId, 'outcome' => 'failed',
            ])->once();
            $this->assertDatabaseEmpty('jobs');
            $this->assertDatabaseEmpty('failed_jobs');
        } finally {
            File::deleteDirectory($directory);
        }
    }

    public function test_configured_recovery_fails_closed_without_a_trusted_default_mailer_and_secure_cookie(): void
    {
        $this->app->instance('env', 'production');
        $origin = 'https://recovery.example.test';
        config([
            'app.url' => $origin, 'app.debug' => false,
            'auth.recovery.enabled' => true,
            'session.secure' => true, 'mail.default' => 'log',
        ]);
        $this->requestAt($origin, 'GET', '/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.password_recovery', 'off');
        config(['mail.default' => 'unknown']);
        $this->requestAt($origin, 'GET', '/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.password_recovery', 'off');
        config(['mail.default' => 'smtp', 'session.secure' => false]);
        $this->requestAt($origin, 'GET', '/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.password_recovery', 'off');
        config(['session.secure' => true, 'auth.recovery.queue_connection' => 'sync']);
        $this->requestAt($origin, 'GET', '/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.password_recovery', 'off');
        config(['auth.recovery.queue_connection' => 'database', 'app.url' => $origin.'/not-an-origin']);
        $this->requestAt($origin, 'GET', '/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.password_recovery', 'off');
    }

    private function workOneRecoveryJob(): void
    {
        $this->assertSame(0, Artisan::call('queue:work', [
            'connection' => 'database',
            '--queue' => DeliverPasswordRecovery::QUEUE,
            '--once' => true,
            '--force' => true,
        ]));
    }

    private function guestRequest(string $method, string $path, array $cookies = [], array $body = []): TestResponse
    {
        return $this->requestAt('https://recovery.example.test', $method, $path, $cookies, $body);
    }

    private function requestAt(string $origin, string $method, string $path, array $cookies = [], array $body = [], array $server = []): TestResponse
    {
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $route->flushController();
        }
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');

        return $this->call($method, $origin.$path, [], $cookies, [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ORIGIN' => $origin,
            'HTTP_SEC_FETCH_SITE' => 'same-origin',
            'HTTP_X_XSRF_TOKEN' => $cookies['XSRF-TOKEN'] ?? '',
        ] + $server, json_encode($body));
    }
}
