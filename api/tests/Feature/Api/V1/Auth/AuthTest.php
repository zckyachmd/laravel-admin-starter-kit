<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Http\Middleware\ApplySessionCookieLifetime;
use App\Models\User;
use App\Platform\Installation\InstallationState;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Session\Middleware\AuthenticateSession;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\PendingCommand;
use Illuminate\Testing\TestResponse;
use LogicException;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'disposable-test-passphrase';

    private const BASE = 'https://identity.example.test/api/v1/auth';

    public function test_seed_and_invalid_input_create_no_account_then_setup_is_idempotent(): void
    {
        try {
            $this->seed();
            $this->fail('Catalog seeding without an established installation must be rejected.');
        } catch (LogicException $exception) {
            $this->assertSame('The permission catalog requires the original installed teams mode.', $exception->getMessage());
        }
        $this->assertDatabaseCount('users', 0);

        $this->artisan('app:install', ['--no-interaction' => true])
            ->assertExitCode(1);
        $this->provision('short')->assertExitCode(1);
        $this->provision(str_repeat('é', 37))->assertExitCode(1);
        $this->provision(self::PASSWORD, 'mismatched')->assertExitCode(1);
        $this->assertSame(0, InstallationState::query()->count());
        $this->assertDatabaseCount('users', 0);

        $this->provision(self::PASSWORD)->assertSuccessful();
        $user = User::query()->sole();
        $this->assertSame('admin@example.test', $user->email);
        $this->assertTrue($user->is_admin);
        $this->assertTrue(Hash::check(self::PASSWORD, $user->password));

        $this->seed();
        $this->assertDatabaseCount('users', 1);
        $this->artisan('app:install')->assertSuccessful();
        $this->assertSame($user->password, $user->refresh()->password);
        $user->delete();
        $this->artisan('app:install')->assertSuccessful();
        $this->assertDatabaseCount('users', 0);
        $this->assertSame(1, InstallationState::query()->count());
    }

    public function test_setup_rolls_back_the_claim_if_user_creation_fails(): void
    {
        $dispatcher = User::query()->getModel()->getEventDispatcher();
        User::setEventDispatcher(clone $dispatcher);
        User::creating(static fn (): bool => false);

        try {
            $this->provision(self::PASSWORD)->assertExitCode(1);
        } finally {
            User::setEventDispatcher($dispatcher);
        }

        $this->assertSame(0, InstallationState::query()->count());
        $this->assertDatabaseCount('users', 0);
        $this->provision(self::PASSWORD)->assertSuccessful();
    }

    public function test_setup_does_not_elevate_existing_users(): void
    {
        User::factory()->create();

        $this->artisan('app:install')->assertExitCode(1);
        $this->assertSame(0, InstallationState::query()->count());
        $this->assertFalse(User::query()->sole()->is_admin);
    }

    public function test_uuid_provider_does_not_accept_a_legacy_numeric_session_identity(): void
    {
        $user = $this->createPortalAdmin();
        $user->setRememberToken('disposable-fixture-token');
        $user->saveOrFail();

        $provider = Auth::guard('web')->getProvider();
        $this->assertSame($user->id, $provider->retrieveById($user->id)?->getAuthIdentifier());
        $this->assertSame($user->id, $provider->retrieveByToken($user->id, 'disposable-fixture-token')?->getAuthIdentifier());
        $this->assertNull($provider->retrieveById(1));
        $this->assertNull($provider->retrieveById('1'));
        $this->assertNull($provider->retrieveByToken('1', 'disposable-fixture-token'));
    }

    public function test_real_csrf_and_cookie_session_login_expiry_and_logout(): void
    {
        $this->provision(self::PASSWORD)->assertSuccessful();

        // Exercise the production middleware and wire cookies through independent kernel requests.
        $this->app->instance('env', 'local');
        config(['session.driver' => 'database', 'session.secure' => true, 'session.expire_on_close' => false]);

        $credentials = ['email' => 'ADMIN@example.test', 'password' => self::PASSWORD, 'remember' => true];
        $this->requestAuth('GET', '/session')->assertUnauthorized();
        $bootstrap = $this->requestAuth('GET', '/csrf')->assertNoContent();
        $cookie = $bootstrap->getCookie(config('session.cookie'), false);
        $xsrf = $bootstrap->getCookie('XSRF-TOKEN', false);
        $this->assertSame(0, $cookie->getExpiresTime());
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertTrue($cookie->isSecure());
        $this->assertSame('lax', $cookie->getSameSite());
        $this->assertNull($cookie->getDomain());
        $this->assertFalse($xsrf->isHttpOnly());
        $this->assertTrue($xsrf->isSecure());
        $anonymous = $this->cookiesFrom($bootstrap);

        $this->requestAuth('POST', '/login', $anonymous, $credentials)->assertStatus(419);
        $this->requestAuth('POST', '/login', $anonymous, $credentials, 'bogus')->assertStatus(419);
        $this->requestAuth('POST', '/login', $anonymous, $credentials, $anonymous['XSRF-TOKEN'], 'same-site')
            ->assertForbidden();

        $this->assertNull(User::query()->sole()->last_login_at);
        $login = $this->requestAuth('POST', '/login', $anonymous, $credentials, $anonymous['XSRF-TOKEN'])
            ->assertOk()->assertExactJson(['two_factor' => false]);
        $this->assertNotNull(User::query()->sole()->last_login_at);
        $knownLogin = now()->subMinutes(5)->startOfSecond();
        User::query()->toBase()->update(['last_login_at' => $knownLogin]);
        $signedIn = $this->cookiesFrom($login);
        $this->assertCount(2, $signedIn);
        $expires = $login->getCookie(config('session.cookie'))->getExpiresTime();
        $this->assertGreaterThan(now()->timestamp, $expires);
        $this->assertLessThanOrEqual(now()->addMinutes(config('session.lifetime'))->timestamp, $expires);
        $this->assertNotSame($bootstrap->getCookie(config('session.cookie'))->getValue(), $login->getCookie(config('session.cookie'))->getValue());
        $this->assertSame('', User::query()->sole()->getRememberToken());

        $this->requestAuth('GET', '/session', $anonymous)->assertUnauthorized();
        $reopened = $this->requestAuth('GET', '/session', $signedIn)->assertExactJson(['data' => [
            'id' => User::query()->sole()->id, 'name' => 'Test Admin', 'email' => 'admin@example.test',
            'active_team_name' => 'Default team',
            'navigation' => [
                'users' => true, 'roles' => false, 'access_requests' => true, 'activity' => true,
                'audit_trail' => true, 'settings' => true, 'diagnostics' => true,
            ],
        ]]);
        $this->assertEquals($knownLogin, User::query()->sole()->last_login_at);
        $this->assertGreaterThan(now()->timestamp, $reopened->getCookie(config('session.cookie'))->getExpiresTime());
        $this->requestAuth('GET', '/session', $signedIn, site: 'cross-site')->assertForbidden();
        $this->requestAuth('POST', '/login', $signedIn, $credentials, $signedIn['XSRF-TOKEN'])->assertConflict();
        $this->requestAuth('POST', '/logout', $signedIn)->assertStatus(419);
        $this->requestAuth('POST', '/logout', $signedIn, token: $anonymous['XSRF-TOKEN'])->assertStatus(419);

        $profileUrl = 'https://identity.example.test/api/v1/account/profile';
        $profile = ['name' => 'Updated Admin'];
        $guest = $this->cookiesFrom($this->requestAuth('GET', '/csrf')->assertNoContent());
        $this->requestBrowser('PATCH', $profileUrl, $guest, $profile, $guest['XSRF-TOKEN'])
            ->assertUnauthorized();
        $this->requestBrowser('PATCH', $profileUrl, $signedIn, $profile)->assertStatus(419);
        $this->requestBrowser('PATCH', $profileUrl, $signedIn, $profile, $anonymous['XSRF-TOKEN'])
            ->assertStatus(419);
        foreach (['same-site', 'cross-site'] as $site) {
            $this->requestBrowser('PATCH', $profileUrl, $signedIn, $profile, $signedIn['XSRF-TOKEN'], $site)
                ->assertForbidden();
        }
        $this->assertSame('Test Admin', User::query()->sole()->name);
        $this->requestBrowser('PATCH', $profileUrl, $signedIn, $profile, $signedIn['XSRF-TOKEN'])
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->requestAuth('GET', '/session', $signedIn)->assertExactJson(['data' => [
            'id' => User::query()->sole()->id, 'name' => 'Updated Admin', 'email' => 'admin@example.test',
            'navigation' => $reopened->json('data.navigation'),
            'active_team_name' => 'Default team',
        ]]);

        $sessionId = $login->getCookie(config('session.cookie'))->getValue();
        $this->assertSame(1, DB::table('sessions')->where('id', $sessionId)
            ->update(['last_activity' => now()->subDay()->timestamp]));
        $this->requestAuth('GET', '/session', $signedIn)->assertUnauthorized();

        $bootstrap = $this->cookiesFrom($this->requestAuth('GET', '/csrf')->assertNoContent());
        $signedIn = $this->cookiesFrom($this->requestAuth('POST', '/login', $bootstrap, $credentials, $bootstrap['XSRF-TOKEN'])->assertOk());
        $expectedAccount = User::query()->sole()->id;
        $logout = $this->requestAuth('POST', '/logout', $signedIn, token: $signedIn['XSRF-TOKEN'], expectedAccount: $expectedAccount)->assertNoContent();
        $this->requestAuth('GET', '/session', $signedIn)->assertUnauthorized();
        $this->assertSame(0, $logout->getCookie(config('session.cookie'))->getExpiresTime());
        $signedOut = $this->cookiesFrom($logout);
        $this->requestAuth('POST', '/logout', $signedOut, token: $signedIn['XSRF-TOKEN'])->assertStatus(419);
        $this->requestAuth('POST', '/logout', $signedOut, token: $signedOut['XSRF-TOKEN'])->assertUnauthorized();
    }

    public function test_cookie_policy_wraps_native_session_middleware_without_moving_protection(): void
    {
        $this->requestAuth('GET', '/csrf')->assertNoContent();
        $router = app('router');
        foreach (['api.v1.auth.login', 'api.v1.auth.session', 'api.v1.auth.totp.complete'] as $name) {
            $stack = $router->gatherRouteMiddleware($router->getRoutes()->getByName($name));
            $ordered = [
                EncryptCookies::class,
                ApplySessionCookieLifetime::class,
                StartSession::class,
                PreventRequestForgery::class,
                AuthenticateSession::class,
            ];
            if ($name === 'api.v1.auth.session') {
                $this->assertContains(Authenticate::class.':web', $stack);
            }
            $previous = -1;
            foreach ($ordered as $class) {
                $index = array_search($class, $stack, true);
                $this->assertIsInt($index, $name.' must use '.$class);
                $this->assertGreaterThan($previous, $index, $name.' must preserve middleware order');
                $previous = $index;
            }
        }
    }

    public function test_legacy_numeric_identity_expires_the_session_instead_of_rewriting_it(): void
    {
        config(['session.driver' => 'database', 'session.secure' => true]);
        $cookieName = config('session.cookie');
        $guest = $this->requestAuth('GET', '/csrf')->assertNoContent();
        $sessionId = $guest->getCookie($cookieName)->getValue();
        $session = DB::table('sessions')->where('id', $sessionId);
        $payload = json_decode(base64_decode($session->value('payload')), true, flags: JSON_THROW_ON_ERROR);
        $payload[Auth::guard('web')->getName()] = 1;
        $session->update(['payload' => base64_encode(json_encode($payload, JSON_THROW_ON_ERROR))]);

        $expired = $this->requestAuth('GET', '/session', $this->cookiesFrom($guest))->assertUnauthorized();

        $this->assertDatabaseMissing('sessions', ['id' => $sessionId]);
        $newId = $expired->getCookie($cookieName)->getValue();
        $this->assertNotSame($sessionId, $newId);
        $this->assertDatabaseHas('sessions', ['id' => $newId, 'user_id' => null]);
        $this->requestAuth('GET', '/session', $this->cookiesFrom($expired))->assertUnauthorized();
    }

    public function test_only_explicit_opt_in_makes_the_same_revocable_session_persistent(): void
    {
        $this->provision(self::PASSWORD)->assertSuccessful();
        $this->app->instance('env', 'local');
        config(['session.driver' => 'database', 'session.secure' => true, 'session.expire_on_close' => false]);
        $credentials = ['email' => 'admin@example.test', 'password' => self::PASSWORD];
        $cookieName = config('session.cookie');

        $this->requestAuth('GET', '/capabilities')->assertJsonPath('data.remember_session', true);
        foreach ([[], ['remember' => false], ['remember' => true]] as $option) {
            $guest = $this->cookiesFrom($this->requestAuth('GET', '/csrf')->assertNoContent());
            $login = $this->requestAuth('POST', '/login', $guest, $credentials + $option, $guest['XSRF-TOKEN'])->assertOk();
            $cookie = $login->getCookie($cookieName);
            $this->assertSame($option === ['remember' => true], $cookie->getExpiresTime() > now()->timestamp);
            $this->assertCount(2, $this->cookiesFrom($login));
            $this->assertSame(1, DB::table('sessions')->where('id', $cookie->getValue())->delete());
            $this->requestAuth('GET', '/session', $this->cookiesFrom($login))->assertUnauthorized();
        }
        $this->assertSame('', User::query()->sole()->getRememberToken());
        $guest = $this->cookiesFrom($this->requestAuth('GET', '/csrf')->assertNoContent());
        $this->requestAuth('POST', '/login', $guest, $credentials + ['remember' => 'true'], $guest['XSRF-TOKEN'])
            ->assertUnprocessable();
        $this->requestAuth('GET', '/session', $guest)->assertUnauthorized();

        config(['session.expire_on_close' => true]);
        $this->requestAuth('GET', '/capabilities')->assertJsonPath('data.remember_session', false);
        $forced = $this->requestAuth('POST', '/login', $guest, $credentials + ['remember' => true], $guest['XSRF-TOKEN'])->assertOk();
        $this->assertSame(0, $forced->getCookie($cookieName)->getExpiresTime());
    }

    public function test_admin_login_rehashes_an_older_bcrypt_password_and_persists_the_guard_fingerprint(): void
    {
        $this->app->instance('env', 'local');
        config([
            'hashing.driver' => 'bcrypt',
            'hashing.bcrypt.rounds' => 5,
            'session.driver' => 'database',
            'session.secure' => true,
        ]);

        $olderHash = password_hash(self::PASSWORD, PASSWORD_BCRYPT, ['cost' => 4]);
        $admin = $this->createPortalAdmin([
            'email' => 'rehash-admin@example.test',
            'password' => $olderHash]);
        $this->assertTrue($admin->refresh()->getAuthPassword() === $olderHash, 'The fixture must retain its older bcrypt hash.');

        $guest = $this->cookiesFrom($this->requestAuth('GET', '/csrf')->assertNoContent());
        $login = $this->requestAuth('POST', '/login', $guest, [
            'email' => $admin->email,
            'password' => self::PASSWORD,
        ], $guest['XSRF-TOKEN'])->assertOk();

        $currentHash = $admin->refresh()->getAuthPassword();
        $hashInfo = password_get_info($currentHash);
        $this->assertSame('bcrypt', $hashInfo['algoName']);
        $this->assertSame(config('hashing.bcrypt.rounds'), $hashInfo['options']['cost']);
        $this->assertTrue(password_verify(self::PASSWORD, $currentHash), 'The rehash must preserve the login password.');

        $sessionId = $login->getCookie(config('session.cookie'))->getValue();
        $session = DB::table('sessions')->where('id', $sessionId)->where('user_id', $admin->id)->sole();
        // Read persisted state before a protected request can initialize the fingerprint.
        $attributes = json_decode(base64_decode($session->payload), true, flags: JSON_THROW_ON_ERROR);
        $expected = Auth::guard('web')->hashPasswordForCookie($currentHash);
        $this->assertTrue($expected === ($attributes['password_hash_web'] ?? null), 'Login must persist the rehashed guard fingerprint.');

        $this->requestAuth('GET', '/session', $this->cookiesFrom($login))->assertOk()->assertJsonPath('data.id', $admin->id);
    }

    public function test_password_change_requires_csrf_and_revokes_both_browser_sessions(): void
    {
        $this->provision(self::PASSWORD)->assertSuccessful();
        $this->app->instance('env', 'local');
        config(['session.driver' => 'database', 'session.secure' => true]);

        $url = 'https://identity.example.test/api/v1/account/password';
        $replacement = '  fictional new passphrase  ';
        $payload = [
            'current_password' => self::PASSWORD,
            'password' => $replacement,
            'password_confirmation' => $replacement,
        ];
        $credentials = ['email' => 'admin@example.test', 'password' => self::PASSWORD];
        $signIn = function (array $credentials): TestResponse {
            $guest = $this->cookiesFrom($this->requestAuth('GET', '/csrf')->assertNoContent());

            return $this->requestAuth('POST', '/login', $guest, $credentials, $guest['XSRF-TOKEN'])->assertOk();
        };
        $initiatorLogin = $signIn($credentials);
        $initiator = $this->cookiesFrom($initiatorLogin);
        $otherLogin = $signIn($credentials + ['remember' => true]);
        $other = $this->cookiesFrom($otherLogin);
        $sessionId = $otherLogin->getCookie(config('session.cookie'))->getValue();
        $this->assertTrue($sessionId !== $initiatorLogin->getCookie(config('session.cookie'))->getValue(), 'The logins must issue distinct sessions.');
        $user = User::query()->sole();
        $session = DB::table('sessions')->where('id', $sessionId)->where('user_id', $user->id)->sole();
        // Read persisted state before a protected request can initialize the fingerprint.
        $attributes = json_decode(base64_decode($session->payload), true, flags: JSON_THROW_ON_ERROR);
        $expected = Auth::guard('web')->hashPasswordForCookie($user->getAuthPassword());
        $this->assertTrue($expected === ($attributes['password_hash_web'] ?? null), 'Login must persist the guard fingerprint.');
        $established = $this->cookiesFrom($signIn($credentials));
        $this->requestAuth('GET', '/session', $established)->assertOk();

        $this->requestBrowser('PUT', $url, $initiator, $payload)->assertStatus(419)
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->requestBrowser('PUT', $url, $initiator, $payload, $other['XSRF-TOKEN'])->assertStatus(419);
        foreach (['same-site', 'cross-site'] as $site) {
            $this->requestBrowser('PUT', $url, $initiator, $payload, $initiator['XSRF-TOKEN'], $site)
                ->assertForbidden()->assertHeader('Cache-Control', 'no-store, private');
        }

        $changed = $this->requestBrowser('PUT', $url, $initiator, $payload, $initiator['XSRF-TOKEN'])
            ->assertNoContent()->assertHeader('Cache-Control', 'no-store, private');
        $guest = $this->cookiesFrom($changed);
        $this->requestAuth('GET', '/session', $initiator)->assertUnauthorized();
        $this->requestAuth('GET', '/session', $other)->assertUnauthorized();
        $this->requestAuth('GET', '/session', $established)->assertUnauthorized();
        $this->requestAuth('GET', '/session', $guest)->assertUnauthorized();
        $this->requestBrowser('PUT', $url, $guest, $payload, $initiator['XSRF-TOKEN'])->assertStatus(419);
        $this->requestBrowser('PUT', $url, $guest, $payload, $guest['XSRF-TOKEN'])->assertUnauthorized()
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->requestAuth('POST', '/login', $guest, $credentials, $guest['XSRF-TOKEN'])->assertUnprocessable();
        $fresh = $this->cookiesFrom($signIn(array_replace($credentials, ['password' => $replacement])));
        $this->requestAuth('GET', '/session', $fresh)->assertOk();
    }

    public function test_disabled_and_invalid_login_share_errors_and_attempts_are_throttled(): void
    {
        $user = User::factory()->create(['is_disabled' => true, 'password' => self::PASSWORD]);
        $attempt = $this->postJson('/api/v1/auth/login', [
            'email' => 'missing@example.test', 'password' => self::PASSWORD,
        ])->assertUnprocessable()->json();

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/login', [
                'email' => $user->email, 'password' => self::PASSWORD,
            ])->assertUnprocessable()->assertExactJson($attempt);
        }

        $this->postJson('/api/v1/auth/login', [
            'email' => $user->email, 'password' => self::PASSWORD,
        ])->assertTooManyRequests();
        $this->assertGuest();
    }

    public function test_case_insensitive_username_login_reports_the_username_in_the_session(): void
    {
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $admin->forceFill(['username' => 'portal.admin'])->save();

        $this->postJson('/api/v1/auth/login', [
            'username' => 'Portal.Admin', 'password' => self::PASSWORD,
        ])->assertOk()->assertExactJson(['two_factor' => false]);

        $this->getJson('/api/v1/auth/session')->assertOk()->assertJsonPath('data.username', 'portal.admin');
    }

    public function test_username_and_email_share_the_login_limit_and_reject_ambiguity(): void
    {
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $admin->forceFill(['username' => 'portal-admin'])->save();
        $login = '/api/v1/auth/login';

        $this->postJson($login, ['username' => 'portal-admin', 'email' => $admin->email, 'password' => self::PASSWORD])
            ->assertUnprocessable();
        $this->postJson($login, ['username' => 'bad@example.test', 'password' => self::PASSWORD])
            ->assertUnprocessable()->assertJsonValidationErrors('username');
        $this->postJson($login, ['username' => 'unknown-admin', 'password' => self::PASSWORD])
            ->assertUnprocessable();
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson($login, ['username' => 'Portal-Admin', 'password' => 'incorrect'])->assertUnprocessable();
        }
        $this->postJson($login, ['email' => $admin->email, 'password' => self::PASSWORD])->assertTooManyRequests();
        $this->assertGuest();
    }

    public function test_username_does_not_allow_a_disabled_or_unset_account_to_login(): void
    {
        $admin = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $admin->forceFill(['username' => 'disabled-admin', 'is_disabled' => true])->save();
        $invalid = $this->postJson('/api/v1/auth/login', ['username' => 'unset-account', 'password' => self::PASSWORD])
            ->assertUnprocessable()->json();

        $this->postJson('/api/v1/auth/login', ['username' => 'Disabled-Admin', 'password' => self::PASSWORD])
            ->assertUnprocessable()->assertExactJson($invalid);
        $this->assertGuest();
    }

    public function test_server_gate_checks_admin_and_disabled_state(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/api/v1/auth/session')->assertForbidden();
        $user->forceFill(['is_admin' => true])->save();
        $this->getJson('/api/v1/auth/session')->assertForbidden();
        $user = $this->createPortalAdmin();
        $this->actingAs($user)->getJson('/api/v1/auth/session')->assertOk()
            ->assertJsonPath('data.navigation.users', true)
            ->assertJsonPath('data.navigation.settings', true)
            ->assertJsonPath('data.navigation.diagnostics', true);
        $user->forceFill(['is_disabled' => true])->save();
        $this->getJson('/api/v1/auth/session')->assertForbidden();
    }

    public function test_other_identity_flows_are_unavailable(): void
    {
        foreach (['register', 'forgot-password', 'reset-password', 'login/passkey',
            'user/confirm-password', 'user/two-factor-authentication', 'user/passkeys', 'email/verification-notification'] as $path) {
            $this->postJson('/'.$path)->assertNotFound();
            $this->postJson('/api/v1/auth/'.$path)->assertNotFound();
        }
    }

    private function provision(string $password, ?string $confirmation = null): PendingCommand
    {
        return $this->artisan('app:install')
            ->expectsQuestion('Admin name', 'Test Admin')
            ->expectsQuestion('Admin email', 'Admin@Example.Test')
            ->expectsQuestion('Admin username (optional)', '')
            ->expectsQuestion('Admin password (at least 8 characters)', $password)
            ->expectsQuestion('Confirm admin password', $confirmation ?? $password);
    }

    private function requestAuth(
        string $method,
        string $path,
        array $cookies = [],
        array $body = [],
        ?string $token = null,
        ?string $site = null,
        ?string $expectedAccount = null,
    ): TestResponse {
        return $this->requestBrowser($method, self::BASE.$path, $cookies, $body, $token, $site, $expectedAccount)
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    private function requestBrowser(
        string $method,
        string $url,
        array $cookies,
        array $body,
        ?string $token = null,
        ?string $site = null,
        ?string $expectedAccount = null,
    ): TestResponse {
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $route->flushController();
        }
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $headers = ['CONTENT_TYPE' => 'application/json'];

        if ($token !== null) {
            $headers['HTTP_X_XSRF_TOKEN'] = $token;
        }

        if ($site !== null) {
            $headers['HTTP_SEC_FETCH_SITE'] = $site;
        }

        if ($expectedAccount !== null) {
            $headers['HTTP_X_EXPECTED_ACCOUNT'] = $expectedAccount;
        }

        return $this->call($method, $url, [], $cookies, [], $headers, json_encode($body));
    }

    private function cookiesFrom(TestResponse $response): array
    {
        $cookies = [];

        foreach ($response->headers->getCookies() as $cookie) {
            $cookies[$cookie->getName()] = $cookie->getValue();
        }

        return $cookies;
    }
}
