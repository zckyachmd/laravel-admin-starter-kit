<?php

namespace Tests\Feature\Api;

use Tests\TestCase;

class ApiDocumentationTest extends TestCase
{
    public function test_api_documentation_is_unavailable_outside_local(): void
    {
        foreach (['testing', 'staging', 'production'] as $environment) {
            $this->app->instance('env', $environment);

            foreach (['/api/docs', '/api/docs/openapi.yaml', '/api/docs/scalar.js'] as $path) {
                $this->get($path)->assertNotFound()->assertHeader('X-Robots-Tag', 'noindex, nofollow');
            }
        }
    }

    public function test_an_unrelated_origin_cannot_read_local_documentation(): void
    {
        $this->app->instance('env', 'local');

        foreach (['/api/docs', '/api/docs/openapi.yaml', '/api/docs/scalar.js'] as $path) {
            $this->get($path, ['Origin' => 'https://other.example.test'])
                ->assertNotFound()
                ->assertHeader('Cross-Origin-Resource-Policy', 'same-origin');
        }
    }

    public function test_local_api_documentation_spec_is_the_canonical_contract(): void
    {
        $this->app->instance('env', 'local');

        $response = $this->get('/api/docs/openapi.yaml')
            ->assertOk()
            ->assertHeader('Content-Type', 'application/yaml')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cross-Origin-Resource-Policy', 'same-origin')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('X-Robots-Tag', 'noindex, nofollow');
        $this->assertSame(
            realpath(base_path('../contracts/openapi/v1.yaml')),
            $response->baseResponse->getFile()->getRealPath(),
        );
    }
}
