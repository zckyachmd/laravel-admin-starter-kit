<?php

namespace Tests\Feature\Integration;

use App\Models\User;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Tests\TestCase;

class BaselineTest extends TestCase
{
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
        $this->get('/')->assertRedirect('/portal/login');
        $this->get('/?lang=id')->assertRedirect('/portal/login?lang=id');
        $this->get('/admin/users')->assertNotFound();
        $this->get('/dashboard')->assertNotFound();
        $this->postJson('/register', [])->assertNotFound();
        $this->postJson('/login', [])->assertNotFound();
        $this->get('/api/v1/unknown')->assertNotFound()
            ->assertHeader('Content-Type', 'application/json');
    }

    public function test_shell_recovers_with_503_when_assets_are_not_built(): void
    {
        $this->withIsolatedStorage(fn () => $this->get('/portal/login')->assertServiceUnavailable());
    }

    public function test_built_shell_is_html_and_not_cacheable_or_indexable(): void
    {
        $this->withIsolatedStorage(function (): void {
            File::put(storage_path('app/client/index.html'), '<!doctype html><title>Baseline</title>');

            $this->get('/portal/login')->assertOk()
                ->assertHeader('Content-Type', 'text/html; charset=UTF-8')
                ->assertHeader('X-Robots-Tag', 'noindex, nofollow')
                ->assertHeader('Cache-Control', 'no-store, private');
        });
    }

    public function test_dashboard_document_requires_an_enabled_admin(): void
    {
        $this->get('/portal/dashboard')->assertRedirect('/portal/login');
        $this->get('/portal/dashboard?lang=id')->assertRedirect('/portal/login?lang=id');
        $this->get('/portal/dashboard?lang=en&next=/dashboard')->assertRedirect('/portal/login');
        $this->getJson('/portal/dashboard?lang=id')->assertUnauthorized();
        $this->actingAs(User::factory()->make(['is_admin' => false, 'is_disabled' => false]))
            ->get('/portal/dashboard')->assertForbidden();
        $this->actingAs(User::factory()->make(['is_admin' => true, 'is_disabled' => true]))
            ->get('/portal/dashboard')->assertForbidden();

        $this->withIsolatedStorage(function (): void {
            File::put(storage_path('app/client/index.html'), '<!doctype html><title>Baseline</title>');

            $this->actingAs(User::factory()->make(['is_admin' => true, 'is_disabled' => false]))
                ->get('/portal/dashboard')->assertOk()
                ->assertHeader('Cache-Control', 'no-store, private');
        });
    }

    public function test_user_directory_document_requires_an_enabled_admin(): void
    {
        $this->get('/portal/users?lang=id')->assertRedirect('/portal/login?lang=id');
        $this->actingAs(User::factory()->make(['is_admin' => false, 'is_disabled' => false]))
            ->get('/portal/users')->assertForbidden();
        $this->actingAs(User::factory()->make(['is_admin' => true, 'is_disabled' => true]))
            ->get('/portal/users')->assertForbidden();

        $this->withIsolatedStorage(function (): void {
            File::put(storage_path('app/client/index.html'), '<!doctype html><title>Baseline</title>');

            $this->actingAs(User::factory()->make(['is_admin' => true, 'is_disabled' => false]))
                ->get('/portal/users')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        });
    }

    private function withIsolatedStorage(callable $check): void
    {
        $original = storage_path();
        $directory = sys_get_temp_dir().'/admin-kit-test-'.Str::uuid();

        try {
            File::ensureDirectoryExists($directory.'/app/client');
            $this->app->useStoragePath($directory);
            $check();
        } finally {
            $this->app->useStoragePath($original);
            File::deleteDirectory($directory);
        }
    }
}
