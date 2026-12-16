<?php

namespace Tests\Feature\Api\V1\Account;

use App\Platform\Auth\PasskeyContext;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class AccountPasskeysTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'http://localhost:18751';

    public function createApplication(): Application
    {
        if ($this->name() !== 'test_one_passkey_switch_enables_management_and_sign_in') {
            return parent::createApplication();
        }

        $env = Env::getRepository();
        $settings = [
            'APP_URL' => self::ORIGIN,
            'AUTH_PASSKEY_ENABLED' => 'true',
            'AUTH_PASSKEY_USER_HANDLE_SECRET' => str_repeat('synthetic-handle-salt-', 2),
        ];
        $previous = [];
        foreach ($settings as $key => $value) {
            $previous[$key] = $env->get($key);
            $env->set($key, $value);
        }

        try {
            return parent::createApplication();
        } finally {
            foreach ($previous as $key => $value) {
                $value === null ? $env->clear($key) : $env->set($key, $value);
            }
        }
    }

    public function test_passkey_management_and_login_are_off_by_default(): void
    {
        $this->assertFalse(PasskeyContext::enabled());
        $this->assertFalse(Route::has('api.v1.account.passkeys.index'));
        $this->postJson('/api/v1/auth/passkey-sign-in-options')->assertNotFound();
        $this->postJson('/api/v1/auth/passkey-sign-in')->assertNotFound();
    }

    public function test_non_loopback_configuration_requires_exact_https_host_and_relying_party(): void
    {
        $this->app->instance('env', 'production');
        config([
            'app.url' => 'https://portal.example.test',
            'auth.passkeys.enabled' => true,
            'auth.passkeys.user_handle_secret' => str_repeat('synthetic-handle-salt-', 2),
        ]);
        $this->assertTrue(PasskeyContext::enabled());

        foreach ([
            'http://portal.example.test',
            'http://localhost',
            'https://127.0.0.1',
            'https://Portal.example.test',
            'https://portal.example.test/',
            'https://portal.example.test:443',
            'https://portal.example.test:0444',
            'https://portal.example.test?region=en',
            'https://portal.example.test#main',
            'https://user@portal.example.test',
        ] as $invalid) {
            config(['app.url' => $invalid]);
            $this->assertFalse(PasskeyContext::enabled(), $invalid);
        }

        config(['app.url' => 'https://portal.example.test:444']);
        $this->assertTrue(PasskeyContext::enabled());
    }

    public function test_one_passkey_switch_enables_management_and_sign_in(): void
    {
        $this->assertTrue(PasskeyContext::enabled());
        $this->assertTrue(Route::has('api.v1.account.passkeys.index'));
        $this->assertTrue(Route::has('api.v1.auth.passkeys.options'));
        $this->assertTrue(Route::has('api.v1.auth.passkeys.sign-in'));
        $password = 'only-a-disposable-passkey-test';
        $user = $this->createPortalAdmin(['password' => $password]);
        $another = $this->createPortalAdmin();
        $this->app->instance('env', 'local');
        config(['app.debug' => false, 'session.driver' => 'database', 'cache.default' => 'database']);

        $this->requestPortal('GET', '/auth/capabilities')->assertJsonPath('data.passkey_sign_in', true);
        $guest = $this->cookies($this->requestPortal('GET', '/auth/csrf')->assertNoContent());
        $this->requestPortal('POST', '/auth/passkey-sign-in-options', $guest)
            ->assertOk()->assertJsonPath('options.rpId', 'localhost')->assertJsonPath('options.userVerification', 'required');
        $this->requestPortal('GET', '/account/passkeys', $guest)->assertUnauthorized();
        $account = $this->cookies($this->requestPortal('POST', '/auth/login', $guest, [
            'email' => $user->email, 'password' => $password,
        ])->assertOk()->assertExactJson(['two_factor' => false]));
        $this->requestPortal('GET', '/auth/session', $account)->assertJsonPath('data.passkeys_available', true);
        $this->requestPortal('GET', '/account/passkeys', $account)->assertExactJson(['data' => []]);
        $this->requestPortal('POST', '/account/passkeys/enrollment-options', $account, ['password' => 'wrong'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->requestPortal('POST', '/account/passkeys/enrollment-options', $account, ['password' => $password])
            ->assertOk()->assertJsonPath('options.rp.id', 'localhost')->assertJsonPath('options.authenticatorSelection.userVerification', 'required');
        $this->assertDatabaseCount('passkeys', 0);

        // Only exercise list/removal and verification options here; the browser owns attestation.
        $own = $user->passkeys()->create(['name' => 'Synthetic key', 'credential_id' => 'YQ', 'credential' => []]);
        $other = $another->passkeys()->create(['name' => 'Other synthetic key', 'credential_id' => 'Yg', 'credential' => []]);
        $this->requestPortal('GET', '/account/passkeys', $account)->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $own->id)->assertJsonMissingPath('data.0.credential');
        $this->requestPortal('POST', '/account/passkeys/verification-options', $account)
            ->assertOk()->assertJsonCount(1, 'options.allowCredentials')->assertJsonPath('options.userVerification', 'required');
        $this->requestPortal('DELETE', '/account/passkeys/'.$other->id, $account, ['password' => $password])->assertNotFound();
        $this->requestPortal('DELETE', '/account/passkeys/'.$own->id, $account, ['password' => $password])->assertNoContent();
        $this->assertDatabaseHas('passkeys', ['id' => $other->id]);
        $this->assertDatabaseMissing('passkeys', ['id' => $own->id]);
        $this->requestPortal('GET', '/auth/session', $account)->assertOk();
        $this->requestPortal('POST', '/auth/passkey-sign-in-options', $account)->assertConflict();
    }

    private function requestPortal(string $method, string $path, array $cookies = [], array $body = []): TestResponse
    {
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $route->flushController();
        }
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $headers = ['CONTENT_TYPE' => 'application/json', 'HTTP_SEC_FETCH_SITE' => 'same-origin'];
        if ($method !== 'GET') {
            $headers['HTTP_ORIGIN'] = self::ORIGIN;
            $headers['HTTP_X_XSRF_TOKEN'] = $cookies['XSRF-TOKEN'];
        }

        $result = $this->call($method, self::ORIGIN.'/api/v1'.$path, [], $cookies, [], $headers, json_encode($body, JSON_THROW_ON_ERROR));

        return $result->assertHeader('Cache-Control', 'no-store, private');
    }

    private function cookies(TestResponse $response): array
    {
        return [
            config('session.cookie') => $response->getCookie(config('session.cookie'), false)->getValue(),
            'XSRF-TOKEN' => $response->getCookie('XSRF-TOKEN', false)->getValue(),
        ];
    }
}
