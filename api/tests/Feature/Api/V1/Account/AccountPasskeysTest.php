<?php

namespace Tests\Feature\Api\V1\Account;

use App\Auth\PasskeyContext;
use App\Models\User;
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
        if ($this->name() !== 'test_configured_portal_lists_and_manages_own_passkeys_without_changing_sign_in') {
            return parent::createApplication();
        }

        $env = Env::getRepository();
        $settings = [
            'APP_URL' => self::ORIGIN,
            'AUTH_PASSKEY_ENABLED' => 'true',
            'AUTH_PASSKEY_ORIGIN' => self::ORIGIN,
            'AUTH_PASSKEY_RP_ID' => 'localhost',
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
        $this->postJson('/api/v1/auth/login/passkey')->assertNotFound();
    }

    public function test_non_loopback_configuration_requires_exact_https_host_and_relying_party(): void
    {
        $this->app->instance('env', 'production');
        config([
            'app.url' => 'https://portal.example.test',
            'passkey.enabled' => true,
            'passkey.origin' => 'https://portal.example.test',
            'passkey.rp_id' => 'portal.example.test',
            'passkey.user_handle_secret' => str_repeat('synthetic-handle-salt-', 2),
        ]);
        $this->assertTrue(PasskeyContext::enabled());

        config(['passkey.rp_id' => 'example.test']);
        $this->assertFalse(PasskeyContext::enabled());

        config(['passkey.rp_id' => 'portal.example.test', 'passkey.origin' => 'http://portal.example.test']);
        $this->assertFalse(PasskeyContext::enabled());
    }

    public function test_configured_portal_lists_and_manages_own_passkeys_without_changing_sign_in(): void
    {
        $this->assertTrue(PasskeyContext::enabled());
        $this->assertTrue(Route::has('api.v1.account.passkeys.index'));
        $password = 'only-a-disposable-passkey-test';
        $user = User::factory()->create(['password' => $password, 'is_admin' => true]);
        $another = User::factory()->create(['is_admin' => true]);
        $this->app->instance('env', 'local');
        config(['app.debug' => false, 'session.driver' => 'database', 'cache.default' => 'database']);

        $guest = $this->cookies($this->requestPortal('GET', '/auth/csrf')->assertNoContent());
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
        $this->requestPortal('POST', '/auth/login/passkey', $account)->assertNotFound();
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

        return $path === '/auth/login/passkey' ? $result : $result->assertHeader('Cache-Control', 'no-store, private');
    }

    private function cookies(TestResponse $response): array
    {
        return [
            config('session.cookie') => $response->getCookie(config('session.cookie'), false)->getValue(),
            'XSRF-TOKEN' => $response->getCookie('XSRF-TOKEN', false)->getValue(),
        ];
    }
}
