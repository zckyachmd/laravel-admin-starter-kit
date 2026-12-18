<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BaselineTest extends TestCase
{
    use RefreshDatabase;

    public function test_baseline_health_returns_only_public_safe_status(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertExactJson(['data' => ['status' => 'ok']])
            ->assertHeader('X-Robots-Tag', 'noindex, nofollow')
            ->assertHeaderMissing('Set-Cookie');
    }

    public function test_api_registration_preserves_browser_middleware_boundaries(): void
    {
        $routes = app('router')->getRoutes();
        $health = $routes->getByName('api.v1.health');
        $this->assertSame('api/v1/health', $health->uri());
        $this->assertContains('api', $health->gatherMiddleware());
        $this->assertNotContains('web', $health->gatherMiddleware());
        $this->assertNotSame('Closure', $health->getActionName());

        foreach (['auth.csrf', 'auth.login', 'auth.logout', 'auth.session', 'account.profile.update', 'account.password.update'] as $name) {
            $route = $routes->getByName('api.v1.'.$name);
            $this->assertStringStartsWith('api/v1/', $route->uri());
            $this->assertContains('api', $route->gatherMiddleware());
            $this->assertContains('web', $route->gatherMiddleware());
            $this->assertNotSame('Closure', $route->getActionName());
        }

        $this->get('/api/api/v1/health')->assertNotFound();
        $this->get('/api/v1/identity/session')->assertNotFound();
        $this->getJson('/api/v1/admin/users')->assertNotFound();

        $users = $routes->getByName('api.v1.portal.users.index');
        $this->assertSame('api/v1/users', $users->uri());
        $this->assertContains('can:access-admin', $users->gatherMiddleware());
    }

    public function test_no_auth_mutations_or_workspace_fallback_are_available(): void
    {
        $this->get('/')->assertNotFound();
        $this->get('/portal/login')->assertNotFound();
        $this->get('/portal/dashboard')->assertNotFound();
        $this->get('/portal/users')->assertNotFound();
        $this->get('/admin/users')->assertNotFound();
        $this->get('/dashboard')->assertNotFound();
        $this->get('/login')->assertNotFound();
        $this->postJson('/register', [])->assertNotFound();
        $this->postJson('/login', [])->assertNotFound();
        $this->get('/api/v1/unknown')->assertNotFound()
            ->assertHeader('Content-Type', 'application/json');
    }

    public function test_public_display_time_zone_does_not_change_storage_time_zone(): void
    {
        foreach ([[null, 'Asia/Jakarta'], ['Not/AZone', 'Asia/Jakarta'], ['America/New_York', 'America/New_York']] as [$setting, $expected]) {
            config(['app.display_timezone' => $setting]);
            $this->getJson('/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.display_timezone', $expected);
            $this->assertSame('UTC', config('app.timezone'));
        }
    }

    public function test_public_auth_capabilities_only_publish_an_explicit_release(): void
    {
        foreach ([null, '', '8f002491', '1.2.3+private', str_repeat('1', 49).'.2.3', "1.2.3\n<secret>"] as $invalid) {
            config(['app.version' => $invalid]);
            $this->getJson('/api/v1/auth/capabilities')->assertOk()->assertJsonMissingPath('data.app_version');
        }

        config(['app.version' => ' 2.4.1-rc.2 ']);
        $this->getJson('/api/v1/auth/capabilities')
            ->assertOk()
            ->assertJsonPath('data.app_version', '2.4.1-rc.2')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeaderMissing('Set-Cookie');
    }

    public function test_public_auth_capabilities_do_not_create_a_session_or_grant_access(): void
    {
        config(['portal.prefix' => '', 'app.version' => null, 'app.display_timezone' => null]);
        $this->getJson('/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.portal_prefix', '');

        config(['portal.prefix' => 'workspace']);

        $this->getJson('/api/v1/auth/capabilities')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeaderMissing('Set-Cookie')
            ->assertExactJson(['data' => [
                'portal_prefix' => 'workspace',
                'display_timezone' => 'Asia/Jakarta',
                'app_name' => config('app.public_name'),
                'password_recovery' => 'off',
                'passkey_sign_in' => false,
                'remember_session' => config('session.driver') === 'database' && config('session.expire_on_close') === false,
            ]]);
        $this->assertNotContains('web', app('router')->getRoutes()
            ->getByName('api.v1.auth.capabilities')->gatherMiddleware());
        $this->getJson('/api/v1/auth/capabilities', ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();

        $this->getJson('/api/v1/auth/session')->assertUnauthorized();
        $this->getJson('/api/v1/users')->assertUnauthorized();
        $this->actingAs(User::factory()->make(['is_admin' => false, 'is_disabled' => false]))
            ->getJson('/api/v1/users')->assertForbidden();
        $this->actingAs(User::factory()->make(['is_admin' => true, 'is_disabled' => true]))
            ->getJson('/api/v1/users')->assertForbidden();
        $this->actingAs($this->createPortalAdmin())->getJson('/api/v1/users')->assertOk();
    }
}
