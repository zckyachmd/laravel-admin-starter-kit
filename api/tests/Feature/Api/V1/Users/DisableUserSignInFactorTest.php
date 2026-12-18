<?php

namespace Tests\Feature\Api\V1\Users;

use App\Actions\Users\DisableUserSignInFactor;
use App\Actions\Users\UserFactorRecoveryApprovals;
use App\Http\Middleware\ApplySessionApiPolicy;
use App\Http\Middleware\ResolveTeamContext;
use App\Models\User;
use App\Models\UserFactorRecoveryRequest;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Laravel\Fortify\Fortify;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\Support\FreshPermissionSchema;
use Tests\TestCase;

final class DisableUserSignInFactorTest extends TestCase
{
    use FreshPermissionSchema;

    private const string ORIGIN = 'https://portal.example.test';

    private const string PASSWORD = 'synthetic-operator-password';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'app.url' => self::ORIGIN, 'app.debug' => false,
            'session.driver' => 'database', 'session.secure' => true,
            'cache.default' => 'database', 'permission.teams' => true,
            'auth.access.team_workspace_enabled' => true, 'auth.access.user_factor_recovery_enabled' => true,
            'auth.passkeys.enabled' => true, 'auth.passkeys.user_handle_secret' => str_repeat('p', 32),
        ]);
        $this->migratePermissionSchema();
        Route::prefix('api/v1/teams/{team}')->name('api.v1.teams.')
            ->middleware(['web', ApplySessionApiPolicy::class, 'auth:web', ResolveTeamContext::class])
            ->group(base_path('routes/api/v1/team-workspace.php'));
    }

    public function test_totp_recovery_clears_only_target_totp_and_sessions_and_projects_minimal_audit(): void
    {
        [$operator, $code] = $this->operator();
        $target = $this->holder();
        $password = $target->getAuthPassword();
        $this->enroll($target);
        $this->storePasskeyAndSession($operator);
        $this->storePasskeyAndSession($target);

        $this->as($operator)->getJson($this->path($target))
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => [
                'can_resend_verification' => false, 'can_disable_passkeys' => true, 'can_disable_totp' => true,
            ]]);

        $approval = $this->seededApprovedHolderProof($operator, $target, 'totp');
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code, $approval), $this->headers($operator))->assertNoContent();
        $consumed = UserFactorRecoveryRequest::query()->findOrFail($approval);
        $this->assertSame($operator->id, $consumed->actor_id);
        $this->assertSame($target->id, $consumed->target_id);
        $this->assertNotNull($consumed->consumed_at);
        $target->refresh();
        $this->assertSame($password, $target->getAuthPassword());
        $this->assertSame(1, $target->mfa_revision);
        $this->assertNull($target->two_factor_secret);
        $this->assertNull($target->two_factor_recovery_codes);
        $this->assertNull($target->two_factor_confirmed_at);
        $this->assertNull($target->remember_token);
        $this->assertDatabaseHas('passkeys', ['user_id' => $target->id]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseHas('sessions', ['id' => 'fixture-'.$operator->id, 'user_id' => $operator->id]);
        $audit = DB::table('audit_log')->where('event', DisableUserSignInFactor::AUDIT_EVENT)->sole();
        $this->assertSame(DisableUserSignInFactor::AUDIT_EVENT, $audit->event);
        $properties = json_decode($audit->properties, true, flags: JSON_THROW_ON_ERROR);
        $this->assertEqualsCanonicalizing(['factor', 'request_id', 'reason', 'reason_detail', 'sessions_revoked'], array_keys($properties));
        $this->assertSame('totp', $properties['factor']);
        $this->assertSame(1, $properties['sessions_revoked']);
        $this->assertStringNotContainsString(self::PASSWORD, $audit->properties);
        $this->assertStringNotContainsString($target->email, $audit->properties);

        $this->getJson(self::ORIGIN.'/api/v1/audit-trail')->assertOk()
            ->assertJsonPath('data.0.event', DisableUserSignInFactor::AUDIT_EVENT)
            ->assertJsonPath('data.0.factor', 'totp')
            ->assertJsonPath('data.0.subject_user_id', $target->id)
            ->assertJsonPath('data.0.reason', 'account_recovery');

        $this->assertDatabaseCount('notifications', 2);
        $this->assertDatabaseMissing('notifications', ['notifiable_id' => $operator->id]);
        foreach (DB::table('notifications')->get() as $notice) {
            $this->assertSame($target->id, $notice->notifiable_id);
            $this->assertNull($notice->team_id);
            $this->assertSame([], json_decode($notice->data, true, flags: JSON_THROW_ON_ERROR));
        }

        $teamId = DB::table('teams')->where('slug', 'default')->value('id');
        $inbox = self::ORIGIN.'/api/v1/teams/'.$teamId.'/notifications';
        $this->as($target)->getJson($inbox)->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonFragment(['type' => 'user_sign_in_factor_recovery_requested'])
            ->assertJsonFragment(['type' => 'user_sign_in_factor_recovery_completed'])
            ->assertJsonMissingPath('data.0.reason')->assertJsonMissingPath('data.0.approval_id');
        $this->as($this->holder())->getJson($inbox)->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_passkey_recovery_requires_bound_owner_proof_and_preserves_totp(): void
    {
        [$operator, $code] = $this->operator();
        $target = $this->holder();
        $other = $this->holder();
        $holderCode = $this->enroll($target);
        $this->enroll($other);
        $before = $target->getRawOriginal('two_factor_secret');
        $codes = $target->getRawOriginal('two_factor_recovery_codes');
        $this->storePasskeyAndSession($target);
        $this->storePasskeyAndSession($other);

        $approval = $this->start($operator, $target, 'passkeys');
        $this->assertSame($approval, $this->start($operator, $target, 'passkeys'));
        $this->assertDatabaseCount('notifications', 1);

        $ownerUrl = self::ORIGIN.'/api/v1/account/factor-recovery';
        $this->as($other)->getJson($ownerUrl)->assertOk()->assertExactJson(['data' => []]);
        $this->postJson($ownerUrl.'/'.$approval.'/approve-totp', [
            'password' => self::PASSWORD, 'totp_code' => $holderCode,
        ], $this->headers($other))->assertNotFound();
        $this->as($operator)->postJson($this->path($target, 'disable-passkeys'), $this->payload($code, $approval), $this->headers($operator))->assertConflict();

        $this->as($target)->getJson($ownerUrl)->assertOk()->assertJsonPath('data.0.id', $approval);
        $this->postJson($ownerUrl.'/'.$approval.'/approve-totp', [
            'password' => self::PASSWORD, 'totp_code' => $holderCode,
        ], $this->headers($target))->assertNoContent();

        $this->as($operator)->postJson($this->path($other, 'disable-passkeys'), $this->payload($code, $approval), $this->headers($operator))->assertConflict();
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code, $approval), $this->headers($operator))->assertConflict();
        $this->postJson($this->path($target, 'disable-passkeys'), $this->payload($code, $approval), $this->headers($operator))->assertNoContent();
        $target->refresh();
        $this->assertDatabaseMissing('passkeys', ['user_id' => $target->id]);
        $this->assertDatabaseMissing('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseHas('passkeys', ['user_id' => $other->id]);
        $this->assertDatabaseHas('sessions', ['user_id' => $other->id]);
        $this->assertSame($before, $target->getRawOriginal('two_factor_secret'));
        $this->assertSame($codes, $target->getRawOriginal('two_factor_recovery_codes'));

        $otherApproval = $this->seededApprovedHolderProof($operator, $other, 'passkeys');
        $this->postJson($this->path($other, 'disable-passkeys'), $this->payload($code, $otherApproval), $this->headers($operator))
            ->assertUnprocessable()->assertJsonValidationErrors('totp_code');
        $this->assertSame(1, DB::table('audit_log')->where('event', DisableUserSignInFactor::AUDIT_EVENT)->count());
        $this->assertNotNull(UserFactorRecoveryRequest::query()->findOrFail($approval)->consumed_at);
        $this->assertNull(UserFactorRecoveryRequest::query()->findOrFail($otherApproval)->consumed_at);
    }

    public function test_approval_cannot_be_used_after_credential_change_or_expiry(): void
    {
        [$operator, $code] = $this->operator();
        $target = $this->holder();
        $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $id = $this->seededApprovedHolderProof($operator, $target, 'totp');
        $target->forceFill(['password' => 'changed-fixture-password'])->saveOrFail();
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code, $id), $this->headers($operator))->assertConflict();

        $id = $this->seededApprovedHolderProof($operator, $target, 'totp');
        $this->travel(11)->minutes();
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code, $id), $this->headers($operator))->assertConflict();
        $this->assertDatabaseMissing('audit_log', ['event' => DisableUserSignInFactor::AUDIT_EVENT]);
        $this->assertNotNull($target->fresh()->two_factor_secret);
    }

    public function test_permission_origin_binding_and_current_operator_proof_are_required(): void
    {
        [$operator, $code] = $this->operator();
        $target = $this->holder();
        $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $path = $this->path($target, 'disable-totp');
        $this->postJson($path, $this->payload($code))->assertUnauthorized();
        $this->as($target)->postJson($path, $this->payload($code), $this->headers($target))->assertForbidden();
        $this->as($operator);
        $this->postJson($path, $this->payload($code), $this->headers($target))->assertConflict();
        $this->postJson($path, $this->payload($code), ['X-Expected-Account' => $operator->id])->assertForbidden();
        $this->postJson($path, $this->payload($code) + ['recovery_code' => 'not-an-operator-factor'], $this->headers($operator))
            ->assertUnprocessable();
        $this->postJson($path, array_replace($this->payload($code), ['reason_detail' => "Invalid\0reason"]), $this->headers($operator))
            ->assertUnprocessable()->assertJsonValidationErrors('reason_detail');
        $this->travel(1)->minutes();
        $approval = $this->seededApprovedHolderProof($operator, $target, 'totp');
        $this->postJson($path, array_replace($this->payload($code, $approval), ['password' => 'incorrect']), $this->headers($operator))
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        Role::query()->where('name', 'super-admin')->sole()->revokePermissionTo(PermissionCatalog::RECOVER_USER_SIGN_IN);
        $this->getJson($this->path($target))->assertOk()->assertJsonPath('data.can_disable_totp', false);
        $this->postJson($path, $this->payload($code), $this->headers($operator))->assertForbidden();
        $this->assertDatabaseMissing('audit_log', ['event' => DisableUserSignInFactor::AUDIT_EVENT]);
        $this->assertNotNull($target->fresh()->two_factor_secret);
    }

    public function test_protected_or_no_usable_fallback_targets_are_never_eligible(): void
    {
        [$operator, $code] = $this->operator();
        $protected = $this->createPortalAdmin();
        $broken = User::factory()->create();
        $broken->forceFill(['two_factor_secret' => 'invalid-enrollment'])->saveOrFail();
        $disabled = User::factory()->create(['is_disabled' => true]);
        $this->storePasskeyAndSession($broken);
        $this->as($operator);

        foreach ([$operator, $protected, $disabled, $broken] as $target) {
            $this->getJson($this->path($target))->assertOk()->assertJsonPath('data.can_disable_passkeys', false);
        }
        $this->postJson($this->path($broken, 'disable-passkeys'), $this->payload($code), $this->headers($operator))->assertConflict();
        $this->postJson($this->path($protected, 'disable-totp'), $this->payload($code), $this->headers($operator))->assertConflict();
        $this->assertDatabaseMissing('audit_log', ['event' => DisableUserSignInFactor::AUDIT_EVENT]);
    }

    public function test_opt_in_is_required_even_with_a_live_approved_request(): void
    {
        [$operator, $code] = $this->operator();
        $target = $this->holder();
        $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $approval = $this->seededApprovedHolderProof($operator, $target, 'totp');

        config(['auth.access.user_factor_recovery_enabled' => false]);
        $this->getJson($this->path($target))->assertOk()->assertJsonPath('data.can_disable_totp', false);
        $this->postJson($this->path($target, 'requests'), ['factor' => 'totp'], $this->headers($operator))->assertServiceUnavailable();
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code, $approval), $this->headers($operator))->assertServiceUnavailable();
        $this->as($target)->getJson(self::ORIGIN.'/api/v1/account/factor-recovery')->assertServiceUnavailable();
        $this->assertNull(UserFactorRecoveryRequest::query()->findOrFail($approval)->consumed_at);
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseMissing('audit_log', ['event' => DisableUserSignInFactor::AUDIT_EVENT]);
    }

    public function test_action_is_unavailable_without_atomic_sessions_and_auditing_must_succeed(): void
    {
        [$operator, $code] = $this->operator();
        $target = $this->holder();
        $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $this->as($operator);

        $approval = $this->seededApprovedHolderProof($operator, $target, 'totp');
        config(['cache.default' => 'array']);
        $this->getJson($this->path($target))->assertOk()->assertJsonPath('data.can_disable_totp', false);
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code), $this->headers($operator))->assertServiceUnavailable();
        config(['cache.default' => 'database']);
        DB::connection()->beforeExecuting(static function (string $query): void {
            if (str_starts_with(strtolower($query), 'insert into') && str_contains($query, 'audit_log')) {
                throw new RuntimeException('Synthetic audit write failure.');
            }
        });
        $this->postJson($this->path($target, 'disable-totp'), $this->payload($code, $approval), $this->headers($operator))->assertInternalServerError();
        $this->assertNotNull($target->fresh()->two_factor_secret);
        $this->assertDatabaseHas('sessions', ['user_id' => $target->id]);
        $this->assertDatabaseHas('passkeys', ['user_id' => $target->id]);
        $this->assertDatabaseMissing('audit_log', ['event' => DisableUserSignInFactor::AUDIT_EVENT]);
    }

    private function as(User $user): self
    {
        $this->withSession(['password_hash_web' => Auth::guard('web')->hashPasswordForCookie($user->getAuthPassword())]);
        $this->actingAs($user, 'web');

        return $this;
    }

    public function test_initial_reason_stays_private_and_cannot_rewrite_matching_approval(): void
    {
        [$operator] = $this->operator();
        $target = $this->holder();
        $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $path = $this->path($target, 'requests');
        $reason = 'Synthetic recorded reason.';
        $this->as($operator);
        foreach ([['unexpected' => 'value'], ['reason' => str_repeat('x', 501)], ['reason' => 'text'.chr(1)]] as $invalid) {
            $this->postJson($path, ['factor' => 'passkeys'] + $invalid, $this->headers($operator))->assertUnprocessable();
        }
        $this->assertDatabaseEmpty('user_factor_recovery_requests');
        $first = $this->postJson($path, ['factor' => 'passkeys', 'reason' => $reason], $this->headers($operator))
            ->assertAccepted()->assertJsonPath('data.approved', false)->assertDontSeeText($reason)->json('data.id');
        $this->postJson($path, ['factor' => 'passkeys', 'reason' => 'It must stay immutable.'], $this->headers($operator))
            ->assertAccepted()->assertJsonPath('data.id', $first);
        $row = DB::table('audit_log')->where('event', UserFactorRecoveryApprovals::AUDIT_EVENT)->sole();
        $properties = json_decode($row->properties, true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame($reason, $properties['reason']);
        $this->assertEqualsCanonicalizing(['factor', 'request_id', 'reason'], array_keys($properties));
        $this->assertDatabaseCount('notifications', 1);
        $this->assertSame([], json_decode(DB::table('notifications')->sole()->data, true, flags: JSON_THROW_ON_ERROR));
        $this->assertDatabaseHas('passkeys', ['user_id' => $target->id]);
        $this->getJson(self::ORIGIN.'/api/v1/audit-trail')->assertOk()->assertDontSeeText($reason);
    }

    public function test_check_only_reads_current_status_for_the_exact_live_approval(): void
    {
        [$operator] = $this->operator();
        $target = $this->holder();
        $targetCode = $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $approval = $this->start($operator, $target, 'passkeys');
        $path = $this->path($target, 'requests').'/'.$approval.'/passkeys';
        $headers = $this->headers($operator);

        $this->getJson($path, $headers)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.id', $approval)->assertJsonPath('data.approved', false)->assertJsonMissingPath('data.reason');
        $this->as($target)->postJson(self::ORIGIN.'/api/v1/account/factor-recovery/'.$approval.'/approve-totp',
            ['password' => self::PASSWORD, 'totp_code' => $targetCode], $this->headers($target))->assertNoContent();
        $this->as($operator)->getJson($path, $headers)->assertOk()->assertJsonPath('data.approved', true);

        [$secondOperator] = $this->operator();
        $this->as($secondOperator)->getJson($path, $this->headers($secondOperator))->assertConflict();
        $this->as($operator)->getJson(str_replace('/passkeys', '/totp', $path), $headers)->assertConflict();
        $this->getJson($this->path($secondOperator, 'requests').'/'.$approval.'/passkeys', $headers)->assertConflict();
        $this->assertDatabaseCount('user_factor_recovery_requests', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertDatabaseCount('audit_log', 1);
    }

    public function test_check_never_recreates_missing_expired_or_changed_approval(): void
    {
        [$operator] = $this->operator();
        $target = $this->holder();
        $this->enroll($target);
        $this->storePasskeyAndSession($target);
        $approval = $this->start($operator, $target, 'passkeys');
        $path = $this->path($target, 'requests').'/'.$approval.'/passkeys';
        $headers = $this->headers($operator);

        $this->getJson(str_replace($approval, '657e4f9b-f62a-4ffb-ab15-43e02c3042b2', $path), $headers)->assertConflict();
        $target->passkeys()->create(['credential_id' => 'fixture-retained', 'name' => 'Synthetic', 'credential' => []]);
        $this->getJson($path, $headers)->assertConflict();
        $this->travel(11)->minutes();
        $this->getJson($path, $headers)->assertConflict();
        $this->assertDatabaseCount('user_factor_recovery_requests', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertDatabaseCount('audit_log', 1);
    }

    private function start(User $actor, User $target, string $factor): string
    {
        return $this->as($actor)->postJson($this->path($target, 'requests'), ['factor' => $factor], $this->headers($actor))
            ->assertAccepted()->json('data.id');
    }

    private function seededApprovedHolderProof(User $actor, User $target, string $factor): string
    {
        // The mutation tests isolate the operator path; a native browser test covers WebAuthn approval.
        $id = $this->start($actor, $target, $factor);
        UserFactorRecoveryRequest::query()->whereKey($id)->update(['approved_at' => now()]);

        return $id;
    }

    private function holder(): User
    {
        $holder = User::factory()->create(['password' => self::PASSWORD]);
        $team = DB::table('teams')->where('slug', 'default')->value('id');
        $role = Role::query()->firstOrCreate(['team_id' => $team, 'name' => 'recovery-holder', 'guard_name' => 'web']);
        $role->syncPermissions([PermissionCatalog::ACCESS, PermissionCatalog::MANAGE_OWN_ACCOUNT]);
        DB::table('team_memberships')->insert(['team_id' => $team, 'user_id' => $holder->id]);
        DB::table('model_has_roles')->insert(['team_id' => $team, 'role_id' => $role->id, 'model_id' => $holder->id, 'model_type' => $holder->getMorphClass()]);

        return $holder;
    }

    /** @return array{User,string} */
    private function operator(): array
    {
        $operator = $this->createPortalAdmin(['password' => self::PASSWORD]);

        return [$operator, $this->enroll($operator)];
    }

    private function enroll(User $user): string
    {
        $provider = new Google2FA;
        $secret = $provider->generateSecretKey();
        $user->forceFill([
            'two_factor_secret' => Fortify::currentEncrypter()->encrypt($secret),
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => Fortify::currentEncrypter()->encrypt('[]'),
        ])->saveOrFail();

        return $provider->getCurrentOtp($secret);
    }

    private function storePasskeyAndSession(User $user): void
    {
        DB::table('sessions')->insert([
            'id' => 'fixture-'.$user->id, 'user_id' => $user->id,
            'payload' => base64_encode('{}'), 'last_activity' => now()->timestamp,
        ]);
        $user->passkeys()->create(['credential_id' => 'fixture-'.$user->id, 'name' => 'Synthetic', 'credential' => []]);
    }

    /** @return array<string,string> */
    private function payload(string $code, string $id = '657e4f9b-f62a-4ffb-ab15-43e02c3042b2'): array
    {
        return ['approval_id' => $id, 'password' => self::PASSWORD, 'totp_code' => $code, 'reason' => 'account_recovery', 'reason_detail' => 'Synthetic lost authenticator case.'];
    }

    private function path(User $target, ?string $action = null): string
    {
        return self::ORIGIN.'/api/v1/users/'.$target->id.'/security-recovery'.($action === null ? '' : '/'.$action);
    }

    /** @return array<string,string> */
    private function headers(User $actor): array
    {
        return ['Origin' => self::ORIGIN, 'X-Expected-Account' => $actor->id];
    }
}
