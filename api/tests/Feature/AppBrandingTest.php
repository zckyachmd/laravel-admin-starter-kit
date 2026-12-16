<?php

namespace Tests\Feature;

use Illuminate\Foundation\Application;
use Illuminate\Support\Env;
use Tests\TestCase;

class AppBrandingTest extends TestCase
{
    private const NAME = 'Nusantara & Co <Tim>';

    public function createApplication(): Application
    {
        $env = Env::getRepository();
        $previous = ['APP_NAME' => $env->get('APP_NAME'), 'PORTAL_PREFIX' => $env->get('PORTAL_PREFIX')];
        $env->set('APP_NAME', self::NAME);
        $env->set('PORTAL_PREFIX', str_contains($this->name(), 'prefix') ? 'workspace' : '');

        try {
            return parent::createApplication();
        } finally {
            foreach ($previous as $key => $value) {
                $value === null ? $env->clear($key) : $env->set($key, $value);
            }
        }
    }

    public function test_canonical_name_is_public_without_the_api_suffix(): void
    {
        $this->assertSame(self::NAME.' API', config('app.name'));
        $this->assertSame(self::NAME, config('app.public_name'));
        $this->assertSame(self::NAME, config('mail.from.name'));
        $this->assertSame('nusantara-co-tim-session', config('session.cookie'));
        $this->getJson('/api/v1/auth/capabilities')
            ->assertOk()
            ->assertJsonPath('data.app_name', self::NAME);
        $this->assertManifest('');
    }

    public function test_prefix_keeps_relative_manifest_identity_and_only_its_configured_path(): void
    {
        $this->assertManifest('/workspace');
        $this->get('/manifest.webmanifest')->assertNotFound();
    }

    private function assertManifest(string $scope): void
    {
        $response = $this->get($scope.'/manifest.webmanifest')
            ->assertOk()
            ->assertHeader('Content-Type', 'application/manifest+json')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertJsonPath('name', self::NAME)
            ->assertJsonPath('short_name', self::NAME)
            ->assertJsonPath('id', './')
            ->assertJsonPath('scope', './')
            ->assertJsonPath('start_url', './dashboard');
        $this->assertSame([], $response->headers->getCookies());
    }
}
