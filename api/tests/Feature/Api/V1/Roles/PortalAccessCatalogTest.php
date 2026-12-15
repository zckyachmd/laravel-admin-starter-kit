<?php

namespace Tests\Feature\Api\V1\Roles;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class PortalAccessCatalogTest extends TestCase
{
    use RefreshDatabase;

    private const CATALOG = '/api/v1/access-catalog';

    public function test_an_enabled_admin_can_read_only_the_existing_role_overview(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);

        $this->actingAs($admin)->getJson(self::CATALOG)
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => [
                ['role' => 'admin', 'sign_in' => true, 'portal_access' => true],
                ['role' => 'member', 'sign_in' => true, 'portal_access' => false],
            ]]);

        $this->actingAs($admin)->postJson(self::CATALOG)->assertMethodNotAllowed();
        $this->assertDatabaseCount('users', 1);
    }

    public function test_the_catalog_is_not_available_to_guests_members_or_disabled_admins(): void
    {
        $this->getJson(self::CATALOG)->assertUnauthorized();

        $member = User::factory()->create(['is_admin' => false]);
        $this->actingAs($member)->getJson(self::CATALOG)->assertForbidden();

        $disabledAdmin = User::factory()->create(['is_admin' => true, 'is_disabled' => true]);
        $this->actingAs($disabledAdmin)->getJson(self::CATALOG)->assertForbidden();
    }
}
