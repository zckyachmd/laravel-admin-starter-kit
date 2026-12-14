<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication;
use Laravel\Fortify\Actions\EnableTwoFactorAuthentication;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class LocalRecoveryPreviewTest extends TestCase
{
    public function createApplication()
    {
        $app = require dirname(__DIR__, 2).'/bootstrap/app.php';

        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $app['config']->set(['recovery.enabled' => true, 'recovery.delivery' => 'local_log']);
            $app['config']->set('portal.prefix', 'qa-portal');
            $app['config']->set('auth.local_totp', false);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_local_preview_resets_password_without_disabling_confirmed_totp(): void
    {
        $directory = sys_get_temp_dir().'/recovery-preview-test-'.Str::random(16);
        mkdir($directory, 0700);
        mkdir($directory.'/app', 0700);
        mkdir($directory.'/app/client', 0700);
        mkdir($directory.'/logs', 0700);
        $database = $directory.'/test.recovery-preview.sqlite';
        touch($database);

        try {
            $this->app->instance('env', 'local');
            $this->app->useStoragePath($directory);
            config([
                'app.url' => 'http://127.0.0.1',
                'app.debug' => false,
                'database.connections.sqlite.database' => $database,
                'session.driver' => 'database',
            ]);
            $this->assertSame(0, Artisan::call('migrate', ['--force' => true]));

            $admin = User::factory()->create(['is_admin' => true, 'email' => 'preview-admin@example.test']);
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
            $this->assertFalse(config('auth.local_totp'));

            file_put_contents($directory.'/app/client/index.html', '<main>Recovery preview test shell</main>');

            $this->guestRequest('GET', '/forgot-password')->assertNotFound();
            $this->guestRequest('GET', '/qa-portal/forgot-password')
                ->assertOk()->assertSee('Recovery preview test shell')
                ->assertHeader('Referrer-Policy', 'no-referrer');

            $bootstrap = $this->guestRequest('GET', '/api/v1/auth/csrf')->assertNoContent();
            $cookies = [
                config('session.cookie') => $bootstrap->getCookie(config('session.cookie'), false)->getValue(),
                'XSRF-TOKEN' => $bootstrap->getCookie('XSRF-TOKEN', false)->getValue(),
            ];

            $issued = $this->guestRequest('POST', '/api/v1/auth/forgot-password', $cookies, ['email' => $admin->email]);
            $issued->assertAccepted()->assertHeader('Cache-Control', 'no-store, private')
                ->assertHeader('Referrer-Policy', 'no-referrer');

            $mailPath = $directory.'/logs/recovery-preview-mail.log';
            $this->assertSame(0600, fileperms($mailPath) & 0777);
            $mail = file_get_contents($mailPath);
            $this->assertSame(1, preg_match('~http://127\.0\.0\.1/qa-portal/reset-password#([^\s]+)~', $mail, $matches));
            parse_str($matches[1], $link);
            $this->assertTrue(($link['email'] ?? null) === $admin->email);
            $this->assertTrue(isset($link['token']));
            $this->assertTrue(! str_contains($issued->getContent(), $link['token']));

            $this->guestRequest('GET', '/qa-portal/reset-password')
                ->assertOk()->assertHeader('Referrer-Policy', 'no-referrer');

            config(['account.password_min_length' => 40]);
            $ordinaryPassword = 'Fictional local recovery test password';
            $this->guestRequest('POST', '/api/v1/auth/reset-password', $cookies, $link + [
                'password' => $ordinaryPassword,
                'password_confirmation' => $ordinaryPassword,
            ])->assertUnprocessable()->assertJsonValidationErrors(['password']);

            $password = 'Fictional local recovery test password above forty characters';
            $this->guestRequest('POST', '/api/v1/auth/reset-password', $cookies, $link + [
                'password' => $password,
                'password_confirmation' => $password,
            ])->assertNoContent()->assertHeader('Referrer-Policy', 'no-referrer');

            $admin->refresh();
            $this->assertTrue(Hash::check($password, $admin->password));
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

    public function test_runtime_preview_routes_fail_closed_even_if_they_were_registered(): void
    {
        config(['recovery.enabled' => false]);
        $this->guestRequest('GET', '/qa-portal/forgot-password')->assertNotFound();

        config(['recovery.enabled' => true, 'recovery.delivery' => 'smtp']);
        $this->guestRequest('GET', '/qa-portal/reset-password')->assertNotFound();

        config(['recovery.delivery' => 'local_log']);
        $this->app->instance('env', 'production');
        $this->guestRequest('GET', '/qa-portal/reset-password')->assertNotFound();
    }

    private function guestRequest(string $method, string $path, array $cookies = [], array $body = []): TestResponse
    {
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $route->flushController();
        }
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');

        return $this->call($method, 'http://127.0.0.1'.$path, [], $cookies, [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ORIGIN' => 'http://127.0.0.1',
            'HTTP_SEC_FETCH_SITE' => 'same-origin',
            'HTTP_X_XSRF_TOKEN' => $cookies['XSRF-TOKEN'] ?? '',
        ], json_encode($body));
    }
}
