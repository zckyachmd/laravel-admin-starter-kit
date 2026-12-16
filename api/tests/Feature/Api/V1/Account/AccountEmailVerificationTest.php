<?php

namespace Tests\Feature\Api\V1\Account;

use App\Actions\Account\ManageAccountEmail;
use App\Jobs\Auth\DeliverAccountEmailVerification;
use App\Models\User;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Queue\DatabaseQueue;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Mockery;
use RuntimeException;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Tests\TestCase;

final class AccountEmailVerificationTest extends TestCase
{
    use RefreshDatabase;

    private const URL = 'https://portal.example.test/api/v1/account/email';

    private const PASSWORD = 'fixture-email-current-password';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'app.url' => 'https://portal.example.test', 'app.debug' => false, 'session.secure' => true,
            'auth.account_email.enabled' => true, 'mail.default' => 'smtp', 'queue.default' => 'database',
        ]);
    }

    public function test_new_mailbox_requires_password_owner_bound_proof_and_single_use(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $owner = $this->createPortalAdmin(['email' => 'old@example.test', 'password' => self::PASSWORD]);
        $other = $this->createPortalAdmin(['email' => 'other@example.test']);
        $this->actingAs($owner);
        $this->getJson(self::URL)->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.email', 'old@example.test')->assertJsonPath('data.status', 'verified');

        $this->postJson(self::URL.'/request', ['email' => 'new@example.test', 'current_password' => 'incorrect'],
            $this->headers($owner))->assertUnprocessable();
        $this->assertCount(0, $mail->messages());
        $this->postJson(self::URL.'/request', ['email' => 'new@example.test', 'current_password' => self::PASSWORD],
            $this->headers($owner))->assertNoContent();
        $this->assertSame('old@example.test', $owner->refresh()->email);
        $this->getJson(self::URL)->assertJsonPath('data.status', 'pending')->assertJsonPath('data.pending_email', 'new@example.test');
        $this->workDelivery();
        $token = $this->token($mail);
        $this->assertDatabaseHas('account_email_verifications', ['user_id' => $owner->id, 'digest' => hash('sha256', $token)]);
        $this->assertDatabaseMissing('account_email_verifications', ['digest' => $token]);

        $this->app['session']->flush();

        $this->actingAs($other)->postJson(self::URL.'/confirm', ['token' => $token], $this->headers($other))->assertUnprocessable();
        $this->assertSame('other@example.test', $other->refresh()->email);
        $this->app['session']->flush();

        $this->actingAs($owner)->postJson(self::URL.'/confirm', ['token' => $token], $this->headers($other))->assertConflict();
        DB::table('password_reset_tokens')->insert(['email' => $owner->email, 'token' => 'synthetic-stale-token', 'created_at' => now()]);
        $this->postJson(self::URL.'/confirm', ['token' => $token], $this->headers($owner))->assertNoContent();
        $this->assertSame('new@example.test', $owner->refresh()->email);
        $this->assertNotNull($owner->email_verified_at);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => 'old@example.test']);
        $this->postJson(self::URL.'/confirm', ['token' => $token], $this->headers($owner))->assertUnprocessable();
    }

    public function test_changing_to_current_mailbox_is_rejected_without_replacing_pending_verification(): void
    {
        $owner = $this->createPortalAdmin([
            'email' => 'old@example.test', 'email_verified_at' => null, 'password' => self::PASSWORD,
        ]);
        $this->actingAs($owner);
        $sameAddress = ['email' => ' OLD@Example.Test ', 'current_password' => self::PASSWORD];

        $this->postJson(self::URL.'/request', $sameAddress, $this->headers($owner))->assertConflict();
        $this->assertDatabaseCount('jobs', 0);
        $this->assertDatabaseCount('account_email_verifications', 0);
        $this->assertDatabaseCount('account_email_verification_deliveries', 0);

        $this->postJson(self::URL.'/request', [
            'email' => 'new@example.test', 'current_password' => self::PASSWORD,
        ], $this->headers($owner))->assertNoContent();
        $pending = DB::table('account_email_verifications')->where('user_id', $owner->id)->sole();
        $delivery = DB::table('account_email_verification_deliveries')->where('user_id', $owner->id)->sole();

        $this->postJson(self::URL.'/request', $sameAddress, $this->headers($owner))->assertConflict();
        $this->assertDatabaseCount('jobs', 1);
        $this->assertDatabaseHas('account_email_verifications', (array) $pending);
        $this->assertDatabaseHas('account_email_verification_deliveries', (array) $delivery);
    }

    public function test_unverified_current_resend_replaces_expired_link_and_delivery_guard_fails_closed(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $owner = $this->createPortalAdmin(['email_verified_at' => null]);
        $this->actingAs($owner)->getJson(self::URL)->assertJsonPath('data.status', 'unverified');
        config(['auth.account_email.enabled' => false]);
        $this->getJson(self::URL)->assertJsonPath('data.can_deliver', false);
        $this->postJson(self::URL.'/resend', [], $this->headers($owner))->assertServiceUnavailable();
        $this->assertCount(0, $mail->messages());
        config(['auth.account_email.enabled' => true]);

        $this->postJson(self::URL.'/resend', [], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $stale = $this->token($mail);
        DB::table('account_email_verifications')->where('user_id', $owner->id)->update(['expires_at' => now()->subMinute()]);
        $this->getJson(self::URL)->assertJsonPath('data.pending_expired', true);
        $this->postJson(self::URL.'/confirm', ['token' => $stale], $this->headers($owner))->assertUnprocessable();
        $this->postJson(self::URL.'/resend', [], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $new = $this->token($mail);
        $this->assertNotSame($stale, $new);
        $this->postJson(self::URL.'/confirm', ['token' => $new], $this->headers($owner))->assertNoContent();
        $this->assertNotNull($owner->refresh()->email_verified_at);
    }

    public function test_a_competing_claim_preserves_the_existing_account_email(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $owner = $this->createPortalAdmin(['email' => 'old@example.test', 'password' => self::PASSWORD]);
        $this->actingAs($owner)->postJson(self::URL.'/request', [
            'email' => 'new@example.test', 'current_password' => self::PASSWORD,
        ], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $token = $this->token($mail);
        User::factory()->create(['email' => 'new@example.test']);
        $this->postJson(self::URL.'/confirm', ['token' => $token], $this->headers($owner))->assertConflict();
        $this->assertSame('old@example.test', $owner->refresh()->email);
    }

    public function test_failed_resend_preserves_the_previously_delivered_link_and_its_expiry(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $owner = $this->createPortalAdmin(['email' => 'old@example.test', 'password' => self::PASSWORD]);
        $this->actingAs($owner)->postJson(self::URL.'/request', [
            'email' => 'new@example.test', 'current_password' => self::PASSWORD,
        ], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $token = $this->token($mail);
        $initial = DB::table('account_email_verifications')->where('user_id', $owner->id)->sole();
        Mail::mailer('smtp')->setSymfonyTransport(new class extends ArrayTransport
        {
            public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
            {
                throw new RuntimeException('Fake SMTP failure with private envelope details.');
            }
        });

        $this->postJson(self::URL.'/resend', [], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $this->assertDatabaseHas('account_email_verifications', (array) $initial);
        $this->getJson(self::URL)->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.pending_email', 'new@example.test')->assertJsonPath('data.pending_expired', false);
        $this->postJson(self::URL.'/confirm', ['token' => $token], $this->headers($owner))->assertNoContent();
        $this->assertSame('new@example.test', $owner->refresh()->email);
    }

    public function test_resend_cannot_resurrect_a_proof_confirmed_during_delivery(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $owner = $this->createPortalAdmin(['email_verified_at' => null]);
        $this->actingAs($owner)->postJson(self::URL.'/resend', [], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $token = $this->token($mail);
        $interleaved = new class(fn () => app(ManageAccountEmail::class)->confirm($owner, $token)) extends ArrayTransport
        {
            public function __construct(private readonly Closure $confirmPrevious)
            {
                parent::__construct();
            }

            public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
            {
                ($this->confirmPrevious)();

                return parent::send($message, $envelope);
            }
        };
        Mail::mailer('smtp')->setSymfonyTransport($interleaved);

        $this->postJson(self::URL.'/resend', [], $this->headers($owner))->assertNoContent();
        $this->workDelivery();
        $this->assertNotNull($owner->refresh()->email_verified_at);
        $this->assertDatabaseMissing('account_email_verifications', ['user_id' => $owner->id]);
        $this->postJson(self::URL.'/confirm', ['token' => $this->token($interleaved)], $this->headers($owner))->assertUnprocessable();
    }

    public function test_superseded_request_and_missing_provider_are_not_sent(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        $owner = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $this->actingAs($owner)->postJson(self::URL.'/request', [
            'email' => 'first@example.test', 'current_password' => self::PASSWORD,
        ], $this->headers($owner))->assertNoContent();
        $this->postJson(self::URL.'/request', [
            'email' => 'second@example.test', 'current_password' => self::PASSWORD,
        ], $this->headers($owner))->assertNoContent();
        $this->assertCount(0, $mail->messages());
        $this->assertDatabaseCount('jobs', 2);
        $this->assertStringNotContainsString('first@example.test', DB::table('jobs')->orderBy('id')->value('payload'));
        $this->workDelivery();
        $this->assertCount(0, $mail->messages());
        config(['mail.default' => 'log']);
        $this->workDelivery();
        $this->assertCount(0, $mail->messages());
        $this->assertDatabaseCount('account_email_verification_deliveries', 0);
    }

    public function test_failed_queue_write_rolls_back_verification_reservation(): void
    {
        $owner = $this->createPortalAdmin(['password' => self::PASSWORD]);
        $queue = Mockery::mock(DatabaseQueue::class);
        $queue->shouldReceive('getDatabase')->andReturn(DB::connection());
        $queue->shouldReceive('push')->once()->andThrow(new RuntimeException('Synthetic queue failure'));
        Queue::shouldReceive('connection')->twice()->with('database')->andReturn($queue);

        $this->actingAs($owner)->postJson(self::URL.'/request', [
            'email' => 'rollback@example.test', 'current_password' => self::PASSWORD,
        ], $this->headers($owner))->assertServiceUnavailable()->assertDontSee('Synthetic queue failure');

        $this->assertDatabaseCount('account_email_verifications', 0);
        $this->assertDatabaseCount('account_email_verification_deliveries', 0);
    }

    public function test_delivery_log_correlates_to_trusted_request_id_without_address_or_proof(): void
    {
        $mail = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($mail);
        Log::spy();
        $owner = $this->createPortalAdmin(['email_verified_at' => null]);
        $requestId = '0123456789abcdef0123456789abcdef';
        $this->withServerVariables(['PORTAL_REQUEST_ID' => $requestId])->actingAs($owner)
            ->postJson(self::URL.'/resend', [], $this->headers($owner) + [
                'X-Request-ID' => 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            ])->assertNoContent();

        $payload = DB::table('jobs')->sole()->payload;
        $this->workDelivery();
        $token = $this->token($mail);
        $this->assertStringNotContainsString($token, $payload);
        Log::shouldHaveReceived('log')->with('info', 'account.email.delivery', [
            'request_id' => $requestId, 'outcome' => 'accepted',
        ])->once();
    }

    private function workDelivery(): void
    {
        $job = Queue::connection('database')->pop(DeliverAccountEmailVerification::QUEUE);
        $this->assertNotNull($job);
        $job->fire();
        $job->delete();
    }

    /** @return array<string, string> */
    private function headers(User $account): array
    {
        return ['Origin' => 'https://portal.example.test', 'X-Expected-Account' => (string) $account->id];
    }

    private function token(ArrayTransport $transport): string
    {
        $message = $transport->messages()->last()->getOriginalMessage();
        $this->assertInstanceOf(Email::class, $message);
        $this->assertSame(1, preg_match('~https://portal\.example\.test/account\?section=profile#verify-email=([a-f0-9]{64})~', (string) $message->getTextBody(), $match));

        return $match[1];
    }
}
