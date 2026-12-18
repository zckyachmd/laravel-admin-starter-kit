<?php

namespace Tests\Feature\Api\V1\Users;

use App\Actions\Users\EndUserSessions;
use App\Jobs\Auth\BroadcastSessionRevoked;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\SessionRealtime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class EndUserSessionsTest extends TestCase
{
    use RefreshDatabase;

    private const string ORIGIN = 'https://portal.example.test';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'app.url' => self::ORIGIN, 'app.debug' => false,
            'session.driver' => 'database', 'session.secure' => true, 'session.lottery' => [0, 100],
        ]);
    }

    public function test_ends_only_target_sessions_preserves_sign_in_and_records_reasonless_audit(): void
    {
        $this->enableSessionRealtime();
        $this->freezeSecond();
        Queue::fake();
        $operator = $this->createPortalAdmin();
        $target = User::factory()->create();
        $other = User::factory()->create();
        $targetCode = $this->enroll($target);
        $this->passkey($target);
        $this->sessionRow($target, 'a');
        $this->sessionRow($target, 'b');
        $this->sessionRow($other, 'c');
        $this->sessionRow($operator, 'd');
        $attributes = $target->refresh()->getAttributes();
        $this->as($operator)->getJson($this->details($target))->assertOk()
            ->assertJsonPath('data.session_control.can_end_all', true)->assertJsonPath('data.session_control.requires_totp', false)
            ->assertJsonPath('data.session_control.active_sessions', 2)
            ->assertJsonPath('data.security.passkey_configured', true)->assertJsonPath('data.security.passkey_count', 1)
            ->assertDontSeeText('Synthetic key label');
        $this->getJson(self::ORIGIN.'/api/v1/users')->assertOk()->assertJsonMissingPath('data.0.security.passkey_count')
            ->assertJsonMissingPath('data.0.session_control');

        $this->postJson($this->path($target), ['password' => 'password'], $this->headers($operator))
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertExactJson(['data' => ['sessions_ended' => 2]]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseHas('sessions', ['id' => str_repeat('c', 40), 'user_id' => $other->id]);
        $this->assertDatabaseHas('sessions', ['id' => str_repeat('d', 40), 'user_id' => $operator->id]);
        $this->assertDatabaseHas('passkeys', ['user_id' => $target->id]);
        $this->assertNull($target->refresh()->remember_token);
        foreach (['password', 'two_factor_secret', 'two_factor_confirmed_at', 'two_factor_recovery_codes', 'mfa_revision', 'status_revision', 'is_disabled'] as $field) {
            $this->assertSame($attributes[$field], $target->getAttributes()[$field], $field);
        }
        Queue::assertPushed(BroadcastSessionRevoked::class, 2);
        foreach (['a', 'b'] as $prefix) {
            Queue::assertPushedOn('portal-realtime', BroadcastSessionRevoked::class,
                fn (BroadcastSessionRevoked $job): bool => $job->channel === SessionRealtime::channel(str_repeat($prefix, 40)));
        }
        $this->assertDatabaseHas('audit_log', [
            'causer_id' => $operator->id, 'subject_id' => $target->id, 'event' => EndUserSessions::AUDIT_EVENT,
            'properties->sessions_ended' => 2, 'created_at' => now()->toDateTimeString(),
        ]);
        $this->getJson(self::ORIGIN.'/api/v1/audit-trail')->assertOk()
            ->assertJsonPath('data.0.event', EndUserSessions::AUDIT_EVENT)
            ->assertJsonPath('data.0.sessions_ended', 2)->assertJsonMissingPath('data.0.reason');

        $this->flushSession();
        Auth::forgetGuards();
        $this->app->forgetInstance('auth.driver');
        $login = $this->postJson(self::ORIGIN.'/api/v1/auth/login', ['email' => $target->email, 'password' => 'password'], ['Origin' => self::ORIGIN])
            ->assertOk()->assertJsonPath('two_factor', true);
        $xsrf = $login->getCookie('XSRF-TOKEN', false)->getValue();
        $this->call('POST', self::ORIGIN.'/api/v1/auth/two-factor-challenge', [], [
            config('session.cookie') => $login->getCookie(config('session.cookie'), false)->getValue(),
            'XSRF-TOKEN' => $xsrf,
        ], [], [
            'HTTP_ORIGIN' => self::ORIGIN, 'HTTP_X_XSRF_TOKEN' => $xsrf, 'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
        ], json_encode(['code' => $targetCode], JSON_THROW_ON_ERROR))->assertNoContent();
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseMissing('sessions', ['id' => str_repeat('a', 40)]);
    }

    public function test_active_session_count_ignores_expired_rows_but_includes_the_lifetime_boundary(): void
    {
        $this->freezeSecond();
        config(['session.lifetime' => 15]);
        $operator = $this->createPortalAdmin();
        $target = User::factory()->create();
        $this->as($operator)->getJson($this->details($target))->assertOk()
            ->assertJsonPath('data.session_control.active_sessions', 0);

        $this->sessionRow($target, 'e');
        $this->sessionRow($target, 'b');
        DB::table('sessions')->where('id', str_repeat('e', 40))
            ->update(['last_activity' => now()->subMinutes(15)->subSecond()->timestamp]);
        DB::table('sessions')->where('id', str_repeat('b', 40))
            ->update(['last_activity' => now()->subMinutes(15)->timestamp]);

        $this->getJson($this->details($target))->assertOk()
            ->assertJsonPath('data.session_control.active_sessions', 1)
            ->assertDontSeeText(str_repeat('b', 40));
        $this->postJson($this->path($target), ['password' => 'password'], $this->headers($operator))
            ->assertOk()->assertExactJson(['data' => ['sessions_ended' => 2]]);
        $this->getJson($this->details($target))->assertOk()
            ->assertJsonPath('data.session_control.active_sessions', 0);
    }

    public function test_zero_sessions_is_audited_and_reason_is_optional_trimmed_and_access_controlled(): void
    {
        $operator = $this->createPortalAdmin();
        $target = User::factory()->create();
        $this->as($operator)->postJson($this->path($target), [
            'password' => 'password', 'reason' => '    Synthetic support follow-up. ',
        ], $this->headers($operator))->assertOk()->assertExactJson(['data' => ['sessions_ended' => 0]]);

        $this->getJson(self::ORIGIN.'/api/v1/audit-trail')->assertOk()
            ->assertJsonPath('data.0.reason', 'Synthetic support follow-up.');
        Role::query()->where('name', 'super-admin')->sole()->revokePermissionTo(PermissionCatalog::END_USER_SESSIONS);
        $this->getJson(self::ORIGIN.'/api/v1/audit-trail')->assertOk()
            ->assertJsonPath('data.0.sessions_ended', 0)->assertJsonMissingPath('data.0.reason');
        $this->getJson($this->details($target))->assertOk()->assertJsonMissingPath('data.session_control');
        $this->postJson($this->path($target), ['password' => 'password'], $this->headers($operator))->assertForbidden();
    }

    public function test_current_totp_is_required_when_enrolled_and_cannot_be_replayed(): void
    {
        config(['cache.default' => 'database']);
        $operator = $this->createPortalAdmin();
        $code = $this->enroll($operator);
        $target = User::factory()->create();
        $second = User::factory()->create();
        $this->sessionRow($target, 't');
        $this->sessionRow($second, 's');
        $this->as($operator)->getJson($this->details($target))->assertOk()->assertJsonPath('data.session_control.requires_totp', true);
        $this->postJson($this->path($target), ['password' => 'password'], $this->headers($operator))
            ->assertUnprocessable()->assertJsonValidationErrors('totp_code');
        $this->postJson($this->path($target), ['password' => 'password', 'totp_code' => $code], $this->headers($operator))->assertOk();
        $this->postJson($this->path($second), ['password' => 'password', 'totp_code' => $code], $this->headers($operator))
            ->assertUnprocessable()->assertJsonValidationErrors('totp_code');
        $this->assertDatabaseHas('sessions', ['user_id' => $second->id]);
        $this->assertDatabaseCount('audit_log', 1);
    }

    public function test_self_protected_platform_and_disabled_accounts_are_not_eligible(): void
    {
        $operator = $this->createPortalAdmin();
        $protected = $this->createPortalAdmin();
        $protected->forceFill(['is_admin' => false])->saveOrFail();
        $disabled = User::factory()->create(['is_disabled' => true]);
        $pending = User::factory()->create(['requires_setup' => true]);

        $this->as($operator);
        foreach ([$operator, $protected, $disabled, $pending] as $target) {
            $this->getJson($this->details($target))->assertOk()
                ->assertJsonStructure(['data' => ['session_control' => ['active_sessions']]])
                ->assertJsonPath('data.session_control.can_end_all', false)
                ->assertJsonPath('data.session_control.active_sessions', null);
            $this->postJson($this->path($target), ['password' => 'password'], $this->headers($operator))->assertConflict();
        }
        $this->assertDatabaseEmpty('audit_log');
    }

    public function test_binding_origin_permission_limits_and_audit_failure_do_not_revoke_sessions(): void
    {
        $operator = $this->createPortalAdmin();
        $target = User::factory()->create();
        $this->sessionRow($target, 't');
        $path = $this->path($target);
        $this->postJson($path, ['password' => 'password'])->assertUnauthorized();

        $this->as($operator);
        $this->postJson($path, ['password' => 'password'], $this->headers($target))->assertConflict();
        $this->postJson($path, ['password' => 'password'], ['X-Expected-Account' => $operator->public_id])->assertForbidden();
        $this->postJson($path, ['password' => 'password', 'reason' => str_repeat('x', 501)], $this->headers($operator))
            ->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson($path, ['password' => 'incorrect'], $this->headers($operator))->assertUnprocessable()->assertJsonValidationErrors('password');
        DB::connection()->beforeExecuting(static function (string $statement): void {
            if (str_starts_with(strtolower($statement), 'insert into') && str_contains($statement, 'audit_log')) {
                throw new RuntimeException('Synthetic audit write failure.');
            }
        });
        $this->postJson($path, ['password' => 'password'], $this->headers($operator))->assertInternalServerError();
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseEmpty('audit_log');
    }

    public function test_requires_csrf_and_fails_closed_when_database_sessions_are_unavailable(): void
    {
        $operator = $this->createPortalAdmin();
        $target = User::factory()->create();
        $this->sessionRow($target, 't');
        $this->as($operator)->withCredentials()->withCookie(config('session.cookie'), str_repeat('a', 40));
        $csrf = $this->getJson($this->details($target))->assertOk()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $headers = $this->headers($operator) + ['Sec-Fetch-Site' => 'same-origin'];
        $this->postJson($this->path($target), ['password' => 'password'], $headers)->assertStatus(419);
        $this->postJson($this->path($target), ['password' => 'password'], $headers + ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        config(['session.connection' => 'separate-session-connection']);
        $this->postJson($this->path($target), ['password' => 'password'], $headers + ['X-XSRF-TOKEN' => $csrf])->assertServiceUnavailable();
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseEmpty('audit_log');
        config(['session.connection' => null]);
        $this->postJson($this->path($target), ['password' => 'password'], $headers + ['X-XSRF-TOKEN' => $csrf])->assertOk();
    }

    private function as(User $actor): self
    {
        $this->withSession(['password_hash_web' => Auth::guard('web')->hashPasswordForCookie($actor->getAuthPassword())]);
        $this->actingAs($actor, 'web');

        return $this;
    }

    private function enroll(User $actor): string
    {
        $engine = new Google2FA;
        $secret = $engine->generateSecretKey();
        $actor->forceFill([
            'two_factor_secret' => Fortify::currentEncrypter()->encrypt($secret),
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('[]'),
        ])->saveOrFail();

        return $engine->getCurrentOtp($secret);
    }

    private function passkey(User $user): void
    {
        $user->passkeys()->create(['credential_id' => 'fixture-'.$user->id, 'name' => 'Synthetic key label', 'credential' => []]);
    }

    private function sessionRow(User $user, string $prefix): void
    {
        DB::table('sessions')->insert([
            'id' => str_repeat($prefix, 40), 'user_id' => $user->id,
            'payload' => base64_encode(serialize([])), 'last_activity' => now()->timestamp,
        ]);
    }

    /** @return array<string,string> */
    private function headers(User $operator): array
    {
        return ['Origin' => self::ORIGIN, 'X-Expected-Account' => $operator->public_id];
    }

    private function path(User $target): string
    {
        return $this->details($target).'/sessions/end-all';
    }

    private function details(User $target): string
    {
        return self::ORIGIN.'/api/v1/users/'.$target->public_id;
    }
}
