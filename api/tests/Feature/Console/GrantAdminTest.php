<?php

namespace Tests\Feature\Console;

use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Contracts\Foundation\MaintenanceMode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\PendingCommand;
use Laravel\Fortify\Fortify;
use Mockery;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Tests\TestCase;

class GrantAdminTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'disposable-admin-grant-proof';

    public function test_console_grant_revokes_only_target_sessions_and_records_minimal_audit(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $target->setRememberToken('synthetic-remember-token');
        $target->saveOrFail();
        $targetSession = $this->sessionFor($target);
        $actorSession = $this->sessionFor($actor);

        $this->grant($actor, $target)->assertSuccessful();
        $this->assertTrue($target->refresh()->is_admin);
        $this->assertEmpty($target->getRememberToken());
        $this->assertDatabaseMissing('sessions', ['id' => $targetSession]);
        $this->assertDatabaseHas('sessions', ['id' => $actorSession]);
        $this->assertDatabaseCount('audit_log', 1);
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => $actor->id, 'subject_id' => $target->id, 'event' => 'admin_role_granted',
            'attribute_changes->old->is_admin' => false, 'attribute_changes->attributes->is_admin' => true,
        ]);
        $this->grant($actor, $target)->assertFailed();
        $this->assertDatabaseCount('audit_log', 1);
    }

    public function test_console_grant_updates_the_installed_spatie_snapshot_without_a_second_grant_path(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $this->assertFalse($target->can('access-admin'));

        $this->grant($actor, $target)->assertSuccessful();

        $this->assertTrue($target->refresh()->can('access-admin'));
        $adminRole = DB::table('roles')->where('name', 'super-admin')->value('id');
        $this->assertDatabaseHas('platform_role_assignments', ['user_id' => $target->id, 'role_id' => $adminRole]);
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $target->id]);
        $this->assertDatabaseCount('audit_log', 1);
    }

    public function test_super_admin_can_grant_limited_app_admin_without_team_membership_or_delegation(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $target->forceFill(['password' => 'disposable-account-member-password'])->save();
        DB::table('team_memberships')->where('user_id', $target->id)->delete();
        $this->artisan('user:manage', ['operation' => 'assign-role', '--platform-role' => 'app-admin'])
            ->expectsQuestion('Existing enabled Super Admin email', $actor->email)
            ->expectsQuestion('Member email to promote', $target->email)
            ->expectsConfirmation("Confirm that portal requests are drained and grant App Admin to {$target->email}? Their sessions will end.", 'yes')
            ->expectsQuestion('Existing Super Admin password', self::PASSWORD)->assertSuccessful();
        $this->assertDatabaseMissing('team_memberships', ['user_id' => $target->id]);
        $this->assertDatabaseHas('audit_log', ['subject_id' => $target->id, 'properties->platform_role' => 'app-admin']);
        $this->assertTrue($target->can('access-admin'));
        $this->assertFalse($target->can('users.read'));

        $this->grant($target, User::factory()->create(), 'disposable-account-member-password')
            ->expectsOutputToContain('The existing Admin credentials could not be verified.')->assertFailed();
    }

    public function test_console_grant_requires_maintenance_and_interactive_confirmation(): void
    {
        $this->maintenance(false);
        $this->artisan('user:manage', ['operation' => 'assign-role'])->assertFailed();
        $this->maintenance();
        $this->artisan('user:manage', ['operation' => 'assign-role', '--no-interaction' => true])->assertFailed();

        [$actor, $target] = $this->accounts();
        $this->artisan('user:manage', ['operation' => 'assign-role'])
            ->expectsQuestion('Existing enabled Super Admin email', $actor->email)
            ->expectsQuestion('Member email to promote', $target->email)
            ->expectsConfirmation($this->confirmation($target), 'no')
            ->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_console_grant_blocks_inactive_or_unfinished_members_and_unverified_admins(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $this->grant($actor, $target, 'wrong-disposable-password')->assertFailed();

        $target->forceFill(['is_disabled' => true])->saveOrFail();
        $this->grant($actor, $target)->assertFailed();
        $target->forceFill(['is_disabled' => false, 'requires_setup' => true])->saveOrFail();
        $this->grant($actor, $target)->assertFailed();

        $target->forceFill(['requires_setup' => false])->saveOrFail();
        $actor->forceFill(['is_disabled' => true])->saveOrFail();
        $this->grant($actor, $target)->assertFailed();

        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_email_based_admin_grant_leaves_unverified_account_unchanged(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $target->forceFill(['email_verified_at' => null, 'remember_token' => 'retained-remember-token'])->saveOrFail();
        $session = $this->sessionFor($target);

        $this->grant($actor, $target)
            ->expectsOutputToContain('The target must verify its current email address')
            ->assertFailed();

        $this->assertFalse($target->refresh()->is_admin);
        $this->assertSame('retained-remember-token', $target->getRememberToken());
        $this->assertDatabaseHas('sessions', ['id' => $session]);
        $this->assertDatabaseMissing('platform_role_assignments', ['user_id' => $target->id]);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_console_grant_accepts_native_totp_after_the_current_admin_password(): void
    {
        $this->maintenance();
        config(['cache.default' => 'database']);
        [$actor, $target] = $this->accounts();
        $targetSession = $this->sessionFor($target);
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $actor->forceFill([
            'two_factor_confirmed_at' => now(),
            'two_factor_secret' => Fortify::currentEncrypter()->encrypt($secret),
        ])->saveOrFail();

        $this->grant($actor, $target, 'wrong-disposable-password')
            ->expectsOutputToContain('Admin credentials could not be verified.')->assertFailed();
        $this->grant($actor, $target)
            ->expectsQuestion('Existing Super Admin authenticator code', 'invalid')
            ->expectsOutputToContain('six-digit authenticator code')->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('audit_log', 0);

        $this->grant($actor, $target)
            ->expectsQuestion('Existing Super Admin authenticator code', $authenticator->getCurrentOtp($secret))
            ->assertSuccessful();
        $this->assertTrue($target->refresh()->is_admin);
        $this->assertDatabaseMissing('sessions', ['id' => $targetSession]);
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => $actor->id, 'subject_id' => $target->id, 'event' => 'admin_role_granted',
            'attribute_changes->old->is_admin' => false, 'attribute_changes->attributes->is_admin' => true,
        ]);
    }

    public function test_console_grant_rejects_incomplete_enrollment_and_unsupported_cache(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $actor->forceFill(['two_factor_secret' => encrypt('synthetic-fixture')])->saveOrFail();

        $this->grant($actor, $target)->expectsOutputToContain('Keep MFA enabled.')->assertFailed();

        $actor->forceFill(['two_factor_confirmed_at' => now()])->saveOrFail();
        config(['cache.default' => 'array']);
        $this->grant($actor, $target)->expectsOutputToContain('requires a shared database cache')->assertFailed();

        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_console_grant_refuses_a_non_database_session_store(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        config(['session.driver' => 'array']);

        $this->grant($actor, $target)->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_audit_write_failure_rolls_back_the_role_and_session_revocation(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $targetSession = $this->sessionFor($target);

        // Keep this failure inside the transaction on both SQLite and MySQL.
        DB::connection()->beforeExecuting(static function (string $query): void {
            if (str_starts_with(strtolower($query), 'insert into') && str_contains($query, 'audit_log')) {
                throw new RuntimeException('Synthetic role audit write interrupted.');
            }
        });

        $this->grant($actor, $target)
            ->expectsOutputToContain('Could not complete or confirm the Admin grant.')
            ->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseHas('sessions', ['id' => $targetSession]);
    }

    private function maintenance(bool $active = true): void
    {
        config(['session.driver' => 'database']);
        $mode = Mockery::mock(MaintenanceMode::class);
        $mode->shouldReceive('active')->andReturn($active);
        $this->app->instance(MaintenanceMode::class, $mode);
    }

    /** @return array{User, User} */
    private function accounts(): array
    {
        $actor = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $target = User::factory()->create();
        DB::transaction(fn () => app(PortalPermissions::class)->syncAccountAccess($target));

        return [$actor, $target];
    }

    private function confirmation(User $target): string
    {
        return "Confirm that portal requests are drained and grant Super Admin to {$target->email}? Their sessions will end.";
    }

    private function grant(User $actor, User $target, string $password = self::PASSWORD): PendingCommand
    {
        return $this->artisan('user:manage', ['operation' => 'assign-role'])
            ->expectsQuestion('Existing enabled Super Admin email', $actor->email)
            ->expectsQuestion('Member email to promote', $target->email)
            ->expectsConfirmation($this->confirmation($target), 'yes')
            ->expectsQuestion('Existing Super Admin password', $password);
    }

    private function sessionFor(User $user): string
    {
        $id = Str::random(40);
        DB::table('sessions')->insert([
            'id' => $id, 'user_id' => $user->id, 'payload' => base64_encode('{}'), 'last_activity' => now()->timestamp,
        ]);

        return $id;
    }
}
