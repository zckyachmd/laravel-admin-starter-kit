<?php

namespace Tests\Feature\Api\V1\Users;

use App\Actions\Users\AssistUserEmailVerification;
use App\Jobs\Auth\DeliverAccountEmailVerification;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Spatie\Permission\Models\Role;
use Symfony\Component\Mime\Email;
use Tests\TestCase;

final class UserSecurityRecoveryTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'https://portal.example.test';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'app.url' => self::ORIGIN, 'app.debug' => false, 'session.secure' => true,
            'auth.account_email.enabled' => true, 'mail.default' => 'smtp', 'queue.default' => 'database',
        ]);
    }

    public function test_authorized_resend_queues_only_current_mailbox_and_owner_confirms(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $operator = $this->createPortalAdmin();
        $target = User::factory()->unverified()->create(['email' => 'recipient@example.test']);
        $path = $this->path($target);
        $this->actingAs($operator, 'web')->getJson($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertExactJson(['data' => [
                'can_resend_verification' => true, 'can_disable_passkeys' => false, 'can_disable_totp' => false,
            ]]);

        $reason = 'Synthetic service request.';
        foreach ([str_repeat('x', 501), 'text'.chr(1), ['wrong shape']] as $invalid) {
            $this->postJson($path.'/resend-verification', ['reason' => $invalid], $this->headers($operator))
                ->assertUnprocessable()->assertJsonValidationErrors('reason');
        }
        $this->postJson($path.'/resend-verification', ['reason' => $reason], $this->headers($operator))->assertNoContent();
        $this->assertNull($target->refresh()->email_verified_at);
        $this->assertDatabaseHas('audit_log', [
            'event' => AssistUserEmailVerification::AUDIT_EVENT, 'causer_id' => $operator->id, 'subject_id' => $target->id,
        ]);
        $this->getJson(self::ORIGIN.'/api/v1/audit-trail')->assertOk()
            ->assertJsonPath('data.0.event', AssistUserEmailVerification::AUDIT_EVENT)
            ->assertJsonPath('data.0.actor_id', $operator->public_id)
            ->assertJsonPath('data.0.subject_user_id', $target->public_id)
            ->assertDontSeeText($target->email)->assertDontSeeText($reason);
        $properties = json_decode(DB::table('audit_log')->sole()->properties, true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame($reason, $properties['reason']);

        $job = Queue::connection('database')->pop(DeliverAccountEmailVerification::QUEUE);
        $this->assertNotNull($job);
        $job->fire();
        $job->delete();

        $this->assertCount(1, $mail->messages());
        $message = $mail->messages()->sole()->getOriginalMessage();
        $this->assertInstanceOf(Email::class, $message);
        $this->assertSame($target->email, $message->getTo()[0]->getAddress());
        $this->assertStringNotContainsString($reason, (string) $message->getTextBody());
        $this->assertSame(1, preg_match('~https://portal\.example\.test/login#verify-registration=([0-9a-f]{64})~',
            (string) $message->getTextBody(), $proof));
        $this->assertStringNotContainsString($proof[1], DB::table('audit_log')->sole()->properties);

        $this->actingAs($target, 'web')->postJson(self::ORIGIN.'/api/v1/auth/registration-email/confirm',
            ['token' => $proof[1]], $this->headers($target))->assertNoContent();
        $this->assertNotNull($target->refresh()->email_verified_at);
        $this->assertSame('recipient@example.test', $target->email);
    }

    public function test_verified_protected_and_pending_change_targets_cannot_be_resent(): void
    {
        $operator = $this->createPortalAdmin();
        $otherAdmin = $this->createPortalAdmin(['email_verified_at' => null]);
        $target = User::factory()->unverified()->create();
        $verified = User::factory()->create();
        $disabled = User::factory()->unverified()->create(['is_disabled' => true]);
        $replacement = 'replacement@example.test';
        DB::table('account_email_verifications')->insert([
            'user_id' => $target->id,
            'email' => $replacement,
            'identity_version' => hash('sha256', $target->email."\0".$target->password),
            'digest' => hash('sha256', 'pending-fixture'),
            'expires_at' => now()->addMinutes(30),
        ]);
        $this->actingAs($operator, 'web');

        foreach ([$operator, $otherAdmin, $target, $verified, $disabled] as $ineligible) {
            $path = $this->path($ineligible);
            $this->getJson($path)->assertOk()->assertJsonPath('data.can_resend_verification', false)->assertDontSeeText($replacement);
            $this->postJson($path.'/resend-verification', [], $this->headers($operator))->assertConflict()->assertDontSeeText($replacement);
        }
        $this->assertDatabaseHas('account_email_verifications', ['user_id' => $target->id, 'email' => $replacement]);
        $this->assertDatabaseEmpty('jobs');
        $this->assertDatabaseEmpty('audit_log');
    }

    public function test_actor_binding_permission_and_mail_availability_are_required(): void
    {
        $operator = $this->createPortalAdmin();
        $target = User::factory()->unverified()->create();
        $path = $this->path($target);
        $this->getJson($path)->assertUnauthorized();
        $this->actingAs($target, 'web')->getJson($path)->assertForbidden();
        $this->actingAs($operator, 'web');

        $this->postJson($path.'/resend-verification', [], $this->headers($target))->assertConflict();
        $this->postJson($path.'/resend-verification', [], ['X-Expected-Account' => $operator->public_id])->assertForbidden();
        $this->postJson($path.'/resend-verification', ['email' => 'other@example.test'], $this->headers($operator))
            ->assertUnprocessable();

        config(['mail.default' => 'array']);
        $this->getJson($path)->assertOk()->assertJsonPath('data.can_resend_verification', false);
        $this->postJson($path.'/resend-verification', [], $this->headers($operator))->assertServiceUnavailable();
        $role = Role::query()->where('name', 'super-admin')->sole();
        $role->revokePermissionTo(PermissionCatalog::RESEND_USER_VERIFICATION);
        $this->getJson($path)->assertOk()->assertJsonPath('data.can_resend_verification', false);
        $role->revokePermissionTo(PermissionCatalog::RECOVER_USER_SIGN_IN);
        $this->getJson($path)->assertForbidden();
        $this->postJson($path.'/resend-verification', [], $this->headers($operator))->assertForbidden();
        $this->assertDatabaseEmpty('jobs');
        $this->assertDatabaseEmpty('audit_log');
    }

    public function test_requires_a_valid_csrf_token_on_the_same_origin(): void
    {
        $operator = $this->createPortalAdmin();
        $target = User::factory()->unverified()->create();
        $this->actingAs($operator, 'web')->withCredentials()->withCookie(config('session.cookie'), str_repeat('a', 40));
        $csrf = $this->getJson($this->path($target))->assertOk()->getCookie('XSRF-TOKEN', false)->getValue();
        $this->app->instance('env', 'local');

        $path = $this->path($target).'/resend-verification';
        $headers = $this->headers($operator) + ['Sec-Fetch-Site' => 'same-origin'];
        $this->postJson($path, [], $headers)->assertStatus(419);
        $this->postJson($path, [], $headers + ['X-XSRF-TOKEN' => 'invalid'])->assertStatus(419);
        $this->assertDatabaseEmpty('jobs');
        $this->postJson($path, [], $headers + ['X-XSRF-TOKEN' => $csrf])->assertNoContent();
    }

    public function test_recipient_budget_is_shared_between_operators(): void
    {
        $a = $this->createPortalAdmin();
        $b = $this->createPortalAdmin();
        $target = User::factory()->unverified()->create();
        $path = $this->path($target).'/resend-verification';
        $this->actingAs($a, 'web')->postJson($path, [], $this->headers($a))->assertNoContent();
        $this->actingAs($b, 'web')->postJson($path, [], $this->headers($b))->assertTooManyRequests()->assertHeader('Retry-After');
        $this->assertDatabaseCount('jobs', 1);
        $this->assertDatabaseCount('audit_log', 1);
    }

    private function path(User $user): string
    {
        return self::ORIGIN.'/api/v1/users/'.$user->public_id.'/security-recovery';
    }

    /** @return array<string, string> */
    private function headers(User $user): array
    {
        return ['Origin' => self::ORIGIN, 'X-Expected-Account' => $user->public_id];
    }
}
