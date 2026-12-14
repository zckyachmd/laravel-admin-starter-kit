<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Contracts\Foundation\MaintenanceMode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\PendingCommand;
use Mockery;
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

    public function test_console_grant_requires_maintenance_and_interactive_confirmation(): void
    {
        $this->maintenance(false);
        $this->artisan('app:grant-admin')->assertFailed();
        $this->maintenance();
        $this->artisan('app:grant-admin', ['--no-interaction' => true])->assertFailed();

        [$actor, $target] = $this->accounts();
        $this->artisan('app:grant-admin')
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

    public function test_console_grant_never_waives_an_admin_authenticator(): void
    {
        $this->maintenance();
        [$actor, $target] = $this->accounts();
        $actor->forceFill(['two_factor_confirmed_at' => now(), 'two_factor_secret' => encrypt('synthetic-fixture')])->saveOrFail();

        $this->grant($actor, $target)->expectsOutputToContain('Keep MFA enabled.')->assertFailed();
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
        return $this->artisan('app:grant-admin')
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
