<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Actions\Account\AccountEmailAvailability;
use App\Jobs\Auth\DeliverAccountEmailVerification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Symfony\Component\Mime\Email;
use Tests\TestCase;

final class RegistrationTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'https://portal.example.test';

    private const API = self::ORIGIN.'/api/v1/auth';

    public function test_public_registration_is_disabled_by_default(): void
    {
        $this->getJson(self::API.'/capabilities')->assertOk()->assertJsonMissingPath('data.registration');
        $this->postJson(self::API.'/register')->assertNotFound();
        $this->assertDatabaseCount('users', 0);
    }

    public function test_registration_only_creates_a_roleless_account_and_verifies_the_original_mailbox(): void
    {
        config([
            'auth.registration_enabled' => true, 'auth.account_email.enabled' => false, 'app.url' => self::ORIGIN,
            'app.debug' => false, 'session.secure' => true, 'queue.default' => 'sync', 'mail.default' => 'array',
        ]);
        Route::middleware('api')->prefix('api')->group(base_path('routes/api.php'));
        $this->assertNull(AccountEmailAvailability::configuredMailer());
        $this->assertNull(AccountEmailAvailability::queueConnection());
        $this->createPortalAdmin();
        $this->getJson('http://portal.example.test/api/v1/auth/capabilities')->assertJsonMissingPath('data.registration');
        config(['session.secure' => false]);
        $this->getJson(self::API.'/capabilities')->assertJsonMissingPath('data.registration');
        config(['session.secure' => true]);
        $response = $this->getJson(self::API.'/capabilities');
        $response->assertJsonPath('data.registration', true);
        $data = ['name' => 'Registration Fixture', 'email' => 'Fixture@example.test',
            'password' => 'fixture-password', 'password_confirmation' => 'fixture-password',
            'is_admin' => true, 'role' => 'super-admin'];
        $this->postJson(self::API.'/register', $data, ['Origin' => 'https://other.example.test'] + $this->headers())->assertForbidden();
        $this->postJson(self::API.'/register', array_replace($data, ['password_confirmation' => 'wrong']), $this->headers())->assertUnprocessable();
        $accepted = $this->postJson(self::API.'/register', $data, $this->headers())->assertAccepted();
        $duplicate = $this->postJson(self::API.'/register', $data, $this->headers())->assertAccepted();
        $this->assertSame($accepted->getContent(), $duplicate->getContent());
        $this->assertDatabaseCount('users', 2);
        $owner = User::query()->where('email', 'fixture@example.test')->sole();
        $this->assertNull($owner->username);
        $this->assertSame('fixture@example.test', $owner->email);
        $this->assertTrue(Hash::check($data['password'], $owner->password));
        $this->assertFalse($owner->is_admin);
        $this->assertFalse($owner->can('access-admin'));
        $this->assertCount(0, $owner->teams);
        $this->assertGuest();
        $this->getJson(self::API.'/registration-email')->assertUnauthorized();
        $this->assertNull($owner->email_verified_at);
        $this->assertDatabaseCount('jobs', 0);
        $this->assertDatabaseCount('account_email_verifications', 0);
        $stale = str_repeat('a', 64);
        config([
            'auth.account_email.enabled' => true, 'queue.default' => 'database', 'mail.default' => 'smtp',
            'mail.mailers.smtp.host' => 'mail.example.test', 'mail.mailers.smtp.port' => 587,
        ]);
        $transport = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($transport);
        $confirm = self::API.'/registration-email/confirm';
        $this->postJson($confirm, ['token' => $stale], $this->headers())->assertUnauthorized();
        $this->postJson(self::API.'/login', ['email' => $owner->email, 'password' => $data['password']], $this->headers())
            ->assertSuccessful();
        $this->assertAuthenticatedAs($owner);
        $this->postJson($confirm, ['token' => $stale], $this->headers())->assertUnprocessable();
        $this->getJson(self::API.'/registration-email')->assertNoContent();
        $this->assertDatabaseCount('jobs', 0);
        $this->assertDatabaseCount('account_email_verifications', 0);
        $this->postJson(self::API.'/access-request', ['reason' => 'Seeking access'], $this->headers())->assertCreated();
        $this->assertNull($owner->refresh()->email_verified_at);
        $this->assertFalse($owner->can('access-admin'));
        $this->postJson(self::API.'/registration-email/resend', ['email' => 'ignored@example.test'], $this->headers())->assertNoContent();
        $firstToken = $this->deliveryToken($transport);
        $this->assertDatabaseHas('account_email_verifications', ['user_id' => $owner->id, 'email' => $owner->email]);
        $this->assertFalse($owner->refresh()->hasVerifiedEmail());
        $this->postJson(self::API.'/registration-email/resend', [], $this->headers())->assertNoContent();
        $token = $this->deliveryToken($transport);
        $this->assertNotSame($firstToken, $token);
        $this->postJson($confirm, ['token' => $firstToken], $this->headers())->assertUnprocessable();
        $this->app['session']->flush();

        $other = User::factory()->create(['email_verified_at' => null, 'password' => $owner->password]);
        $this->app['auth']->forgetGuards();
        $this->actingAs($other);
        $this->postJson($confirm, ['token' => $token], $this->headers())->assertUnprocessable();
        $this->getJson(self::API.'/registration-email')->assertNoContent();

        config(['auth.registration_enabled' => false]);
        $this->app['session']->flush();

        $this->app['auth']->forgetGuards();
        $this->actingAs($owner)->postJson($confirm, ['token' => $token], $this->headers())->assertNoContent();
        $this->assertNotNull($owner->refresh()->email_verified_at);
        $this->getJson(self::API.'/registration-email')->assertNotFound();
        $this->postJson($confirm, ['token' => $token], $this->headers())->assertForbidden();
        $this->assertFalse($owner->can('access-admin'));
        $this->assertCount(0, $owner->teams);
    }

    /** @return array<string, string> */
    private function headers(): array
    {
        $this->withSession(['_token' => 'registration-test-csrf']);

        return ['Origin' => self::ORIGIN, 'X-XSRF-TOKEN' => encrypt(str_repeat('a', 40).'|registration-test-csrf', false)];
    }

    private function deliveryToken(ArrayTransport $transport): string
    {
        $job = Queue::connection('database')->pop(DeliverAccountEmailVerification::QUEUE);
        $this->assertNotNull($job);
        $job->fire();
        $job->delete();
        $message = $transport->messages()->last()?->getOriginalMessage();
        $this->assertInstanceOf(Email::class, $message);
        $this->assertSame(1, preg_match('~https://portal\.example\.test/login#verify-registration=([0-9a-f]{64})~', (string) $message->getTextBody(), $parts));

        return $parts[1];
    }
}
