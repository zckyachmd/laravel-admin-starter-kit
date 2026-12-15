<?php

namespace Tests\Feature\Api\V1\Portal;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class PortalDiagnosticsTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/diagnostics';

    public function test_enabled_admin_can_read_only_the_allowlisted_status(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web')
            ->getJson(self::API, ['Origin' => 'http://localhost', 'Sec-Fetch-Site' => 'same-origin'])
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => ['application' => 'ok', 'database' => 'not_checked']]);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('user_status_audits', 0);
    }

    public function test_portal_access_is_required_on_both_routes(): void
    {
        $this->getJson(self::API)->assertUnauthorized()->assertHeader('Cache-Control', 'no-store, private');
        $this->get('/portal/diagnostics')->assertRedirect('/portal/login');

        foreach ([[], ['is_admin' => true, 'is_disabled' => true]] as $attributes) {
            $this->actingAs(User::factory()->create($attributes), 'web');
            $this->getJson(self::API)->assertForbidden()->assertHeader('Cache-Control', 'no-store, private');
            $this->get('/portal/diagnostics')->assertForbidden();
        }
    }

    public function test_cross_origin_diagnostics_denied_and_liveness_unchanged(): void
    {
        $this->actingAs(User::factory()->create(['is_admin' => true]), 'web');
        $this->getJson(self::API, ['Sec-Fetch-Site' => 'cross-site'])->assertForbidden();
        $this->getJson(self::API, ['Origin' => 'https://other.example.test'])->assertForbidden();
        $this->getJson('/api/v1/health')->assertOk()->assertExactJson(['data' => ['status' => 'ok']]);
        $this->get('/up')->assertOk();
    }
}
