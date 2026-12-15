<?php

namespace Tests\Feature\Console;

use App\Models\User;
use Database\Seeders\PermissionCatalogSeeder;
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
        $this->assertDatabaseCount('user_role_audits', 1);
        $this->assertDatabaseHas('user_role_audits', [
            'actor_id' => $actor->id, 'target_id' => $target->id,
            'old_is_admin' => false, 'new_is_admin' => true,
        ]);
        $this->grant($actor, $target)->assertFailed();
        $this->assertDatabaseCount('user_role_audits', 1);
    }

    public function test_console_grant_updates_the_installed_spatie_snapshot_without_a_second_grant_path(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        DB::table('first_admin_claims')->insert(['id' => 1, 'permission_teams' => true]);
        $this->seed(PermissionCatalogSeeder::class);
        config(['permission.enforce_portal_access' => true]);
        $this->assertFalse($target->can('access-admin'));

        $this->grant($actor, $target)->assertSuccessful();

        $this->assertTrue($target->refresh()->can('access-admin'));
        $adminRole = DB::table('roles')->where('name', 'admin')->value('id');
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $target->id, 'role_id' => $adminRole]);
        $this->assertSame(1, DB::table('model_has_roles')->where('model_id', $target->id)->count());
        $this->assertDatabaseCount('user_role_audits', 1);
    }

    public function test_console_grant_requires_maintenance_and_interactive_confirmation(): void
    {
        $this->maintenance(false);
        $this->artisan('user:grant-admin')->assertFailed();
        $this->maintenance();
        $this->artisan('user:grant-admin', ['--no-interaction' => true])->assertFailed();

        [$actor, $target] = $this->accounts();
        $this->artisan('user:grant-admin')
            ->expectsQuestion('Existing enabled Admin email', $actor->email)
            ->expectsQuestion('Member email to promote', $target->email)
            ->expectsConfirmation($this->confirmation($target), 'no')
            ->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('user_role_audits', 0);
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
        $this->assertDatabaseCount('user_role_audits', 0);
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
            ->expectsQuestion('Existing Admin authenticator code', 'invalid')
            ->expectsOutputToContain('six-digit authenticator code')->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('user_role_audits', 0);

        $this->grant($actor, $target)
            ->expectsQuestion('Existing Admin authenticator code', $authenticator->getCurrentOtp($secret))
            ->assertSuccessful();
        $this->assertTrue($target->refresh()->is_admin);
        $this->assertDatabaseMissing('sessions', ['id' => $targetSession]);
        $this->assertDatabaseHas('user_role_audits', [
            'actor_id' => $actor->id, 'target_id' => $target->id,
            'old_is_admin' => false, 'new_is_admin' => true,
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
        $this->assertDatabaseCount('user_role_audits', 0);
    }

    public function test_console_grant_refuses_a_non_database_session_store(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        config(['session.driver' => 'array']);

        $this->grant($actor, $target)->assertFailed();
        $this->assertFalse($target->refresh()->is_admin);
        $this->assertDatabaseCount('user_role_audits', 0);
    }

    public function test_audit_write_failure_rolls_back_the_role_and_session_revocation(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $targetSession = $this->sessionFor($target);

        // Keep this failure inside the transaction on both SQLite and MySQL.
        DB::connection()->beforeExecuting(static function (string $query): void {
            if (str_starts_with(strtolower($query), 'insert into') && str_contains($query, 'user_role_audits')) {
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
        return [
            User::factory()->create(['is_admin' => true, 'password' => self::PASSWORD]),
            User::factory()->create(),
        ];
    }

    private function confirmation(User $target): string
    {
        return "Confirm that portal requests are drained and grant Admin to {$target->email}? Their sessions will end.";
    }

    private function grant(User $actor, User $target, string $password = self::PASSWORD): PendingCommand
    {
        return $this->artisan('user:grant-admin')
            ->expectsQuestion('Existing enabled Admin email', $actor->email)
            ->expectsQuestion('Member email to promote', $target->email)
            ->expectsConfirmation($this->confirmation($target), 'yes')
            ->expectsQuestion('Existing Admin password', $password);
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
