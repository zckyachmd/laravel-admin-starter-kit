<?php

namespace Tests\Feature\Integration;

use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RetireMemberInvitationsTest extends TestCase
{
    public function test_install_omits_legacy_account_activation_but_keeps_team_and_platform_authorization(): void
    {
        $this->artisan('migrate')->assertSuccessful();

        $this->assertFalse(Schema::hasTable('member_invitations'));
        $this->assertTrue(Schema::hasTable('team_invitations'));
        $this->assertFalse(Schema::hasTable('platform_roles'));
        $this->assertTrue(Schema::hasTable('platform_role_assignments'));
        $this->postJson('/api/v1/auth/accept-invitation', [])->assertNotFound();
        $this->postJson('/api/v1/users/1/invitation', [])->assertNotFound();
    }
}
