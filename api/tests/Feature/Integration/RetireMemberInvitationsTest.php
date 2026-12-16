<?php

namespace Tests\Feature\Integration;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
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

    public function test_upgrade_discards_pending_setup_tokens_but_preserves_settings_and_audit_history(): void
    {
        $this->artisan('migrate')->assertSuccessful();
        Schema::create('member_invitations', function (Blueprint $table): void {
            $table->id();
            $table->string('token_digest');
        });
        DB::table('member_invitations')->insert(['token_digest' => hash('sha256', 'legacy-fixture')]);
        DB::table('settings')->insert([
            ['group' => 'onboarding', 'name' => 'member_invitations', 'payload' => 'true'],
            ['group' => 'onboarding', 'name' => 'team_direct_add', 'payload' => 'false'],
        ]);
        $auditCount = DB::table('audit_log')->count();

        $migration = require database_path('legacy-migrations/2026_12_16_000065_retire_member_invitations.php');
        $migration->up();
        $migration->up();

        $this->assertFalse(Schema::hasTable('member_invitations'));
        $this->assertDatabaseMissing('settings', ['group' => 'onboarding', 'name' => 'member_invitations']);
        $this->assertDatabaseHas('settings', ['group' => 'onboarding', 'name' => 'team_direct_add']);
        $this->assertDatabaseCount('audit_log', $auditCount);
    }
}
