<?php

namespace Tests\Feature\Console;

use App\Models\User;
use Illuminate\Contracts\Foundation\MaintenanceMode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\PendingCommand;
use Laravel\Fortify\Fortify;
use Mockery;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Tests\TestCase;

final class ResetUserTwoFactorTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'synthetic-admin-password-321';

    public function test_reset_clears_only_target_access_records_and_writes_minimal_audit(): void
    {
        [$actor, $target, $code] = $this->fixtures();

        $this->reset($actor, $target, self::PASSWORD, $code)->assertSuccessful();
        $this->assertNull($target->fresh()->two_factor_secret);
        $this->assertNull($target->fresh()->two_factor_confirmed_at);
        $this->assertNull($target->fresh()->two_factor_recovery_codes);
        $this->assertDatabaseHas('users', ['id' => $target->id, 'remember_token' => null, 'mfa_revision' => 1]);
        $this->assertNotNull($actor->fresh()->two_factor_confirmed_at);
        foreach (['sessions', 'passkeys'] as $table) {
            $this->assertDatabaseHas($table, ['user_id' => $actor->id]);
            $this->assertDatabaseMissing($table, ['user_id' => $target->id]);
        }
        $this->assertDatabaseHas('password_reset_tokens', ['email' => $actor->email]);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $target->email]);
        $this->assertDatabaseHas('audit_log', ['causer_id' => $actor->id, 'subject_id' => $target->id, 'event' => 'console_user_two_factor_reset']);
    }

    public function test_reset_requires_a_different_verified_enrolled_admin(): void
    {
        [$actor, $target, $code] = $this->fixtures();
        $this->artisan('user:manage', ['operation' => 'reset-2fa'])
            ->expectsQuestion('Existing enabled Admin email', $actor->email)
            ->expectsQuestion('Account email to reset', $actor->email)
            ->assertFailed();
        $this->reset($actor, $target, self::PASSWORD, 'invalid')->assertFailed();
        $this->reset($actor, $target, 'incorrect-synthetic-password', $code)->assertFailed();
        $actor->forceFill(['two_factor_confirmed_at' => null])->saveOrFail();
        $this->reset($actor, $target, self::PASSWORD, $code)->assertFailed();
        $this->assertNotNull($target->fresh()->two_factor_confirmed_at);
        $this->assertSame(0, $target->fresh()->mfa_revision);
        $this->assertDatabaseCount('audit_log', 0);
    }

    public function test_reset_and_session_revocation_roll_back_if_the_audit_write_fails(): void
    {
        [$actor, $target, $code] = $this->fixtures();
        DB::connection()->beforeExecuting(static function (string $query): void {
            if (str_starts_with(strtolower($query), 'insert into') && str_contains($query, 'audit_log')) {
                throw new RuntimeException('Synthetic reset audit failure.');
            }
        });
        $this->reset($actor, $target, self::PASSWORD, $code)->assertFailed();
        $this->assertNotNull($target->fresh()->two_factor_confirmed_at);
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseHas('passkeys', ['user_id' => $target->id]);
        $this->assertDatabaseHas('password_reset_tokens', ['email' => $target->email]);
    }

    /** @return array{User, User, string} */
    private function fixtures(): array
    {
        config(['cache.default' => 'database', 'session.driver' => 'database']);
        $mode = Mockery::mock(MaintenanceMode::class);
        $mode->shouldReceive('active')->andReturn(true);
        $this->app->instance(MaintenanceMode::class, $mode);
        $actor = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $target = User::factory()->create();
        $provider = new Google2FA;
        $code = '';
        foreach ([$actor, $target] as $user) {
            $secret = $provider->generateSecretKey();
            if ($user->is($actor)) {
                $code = $provider->getCurrentOtp($secret);
            }
            $user->forceFill([
                'two_factor_secret' => Fortify::currentEncrypter()->encrypt($secret),
                'two_factor_confirmed_at' => now(),
                'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('[]'),
                'remember_token' => 'synthetic-token',
            ])->saveOrFail();
            DB::table('sessions')->insert([
                'id' => "synthetic-{$user->id}", 'user_id' => $user->id,
                'payload' => base64_encode('{}'), 'last_activity' => now()->timestamp,
            ]);
            DB::table('passkeys')->insert([
                'user_id' => $user->id, 'name' => 'Synthetic', 'credential_id' => "fixture-{$user->id}", 'credential' => '{}',
            ]);
            DB::table('password_reset_tokens')->insert(['email' => $user->email, 'token' => 'synthetic-token']);
        }

        return [$actor, $target, $code];
    }

    private function reset(User $actor, User $target, string $password, string $code): PendingCommand
    {
        return $this->artisan('user:manage', ['operation' => 'reset-2fa'])
            ->expectsQuestion('Existing enabled Admin email', $actor->email)
            ->expectsQuestion('Account email to reset', $target->email)
            ->expectsConfirmation("Reset the authenticator for {$target->email}? Their sessions, passkeys and recovery codes will be revoked.", 'yes')
            ->expectsQuestion('Existing Admin password', $password)
            ->expectsQuestion('Existing Admin authenticator code', $code);
    }
}
