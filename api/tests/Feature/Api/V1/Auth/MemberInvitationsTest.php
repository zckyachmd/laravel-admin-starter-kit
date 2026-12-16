<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Actions\Auth\SendMemberInvitation;
use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Contracts\Mail\Mailer;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Mail\SentMessage;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Mockery;
use RuntimeException;
use SensitiveParameter;
use Tests\TestCase;

final class MemberInvitationsTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'http://127.0.0.1';

    private const PASSWORD = 'Fictional Member setup password';

    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $app->afterBootstrapping(LoadConfiguration::class, function ($app): void {
            $app['config']->set([
                'auth.invitations.local_preview' => true,
                'app.debug' => false,
                'app.url' => self::ORIGIN,
                'portal.prefix' => 'qa-portal',
            ]);
        });
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    public function test_copy_invitation_completes_pending_member_once_without_granting_admin_access(): void
    {
        $admin = $this->createPortalAdmin();
        $member = $this->pending();
        $this->actingAs($admin, 'web');

        $this->getJson(self::ORIGIN.'/api/v1/users')->assertOk()
            ->assertJsonFragment(['id' => $member->id, 'requires_setup' => true])
            ->assertJsonPath('meta.invitation_available', true);
        $this->patchJson(self::ORIGIN.'/api/v1/users/'.$member->id.'/status', ['is_disabled' => false])->assertConflict();

        $issued = $this->issue($member, 'link')->assertCreated()
            ->assertHeader('Referrer-Policy', 'no-referrer')
            ->assertHeader('Cache-Control', 'no-store, private');
        $url = $issued->json('data.url');
        $this->assertTrue(str_starts_with($url, self::ORIGIN.'/qa-portal/accept-invitation#token='));
        $token = $this->token($url);
        $digest = DB::table('member_invitations')->where('user_id', $member->id)->value('token_digest');
        $this->assertTrue(is_string($digest) && hash_equals(hash('sha256', $token), $digest));
        $this->assertTrue($member->refresh()->is_disabled);

        InstanceSettings::set('member_invitations', false);
        $this->getJson(self::ORIGIN.'/api/v1/users')->assertOk()->assertJsonMissingPath('meta.invitation_available');
        $this->issue($member, 'link')->assertNotFound();

        Auth::forgetGuards();
        $this->accept($token)->assertNoContent()->assertHeader('Referrer-Policy', 'no-referrer');
        $this->assertFalse($member->refresh()->is_admin);
        $this->assertFalse($member->is_disabled);
        $this->assertFalse($member->requires_setup);
        $this->assertNull($member->email_verified_at);
        $this->assertTrue(Hash::check(self::PASSWORD, $member->password));
        $this->assertGuest('web');
        $this->assertDatabaseMissing('member_invitations', ['user_id' => $member->id]);
        $this->accept($token)->assertUnprocessable()->assertJsonValidationErrors('token');
        $this->assertDatabaseHas('audit_log', [
            'subject_id' => $member->id, 'causer_id' => $admin->id, 'event' => 'member_invitation.issued', 'properties->channel' => 'link',
        ]);
        $this->assertDatabaseHas('audit_log', [
            'subject_id' => $member->id, 'causer_id' => null, 'event' => 'member_invitation.accepted',
        ]);
    }

    public function test_preview_email_logs_only_to_private_disposable_mailbox(): void
    {
        $storage = sys_get_temp_dir().'/member-mail-preview-'.Str::random(16);
        mkdir($storage, 0700);
        mkdir($storage.'/logs', 0700);
        $this->app->useStoragePath($storage);

        try {
            $admin = $this->createPortalAdmin();
            $this->actingAs($admin, 'web');
            $member = $this->pending();

            $this->issue($member, 'email')->assertCreated()
                ->assertJsonPath('data.delivery', 'preview_log')
                ->assertJsonMissingPath('data.url');
            $mail = $storage.'/logs/member-invitation-preview-mail.log';
            $this->assertTrue(is_file($mail) && (fileperms($mail) & 0777) === 0600);
            $this->assertSame(1, preg_match('~http://127\.0\.0\.1/qa-portal/accept-invitation#[^\s]+~', file_get_contents($mail), $matches));

            Auth::forgetGuards();
            $this->accept($this->token($matches[0]))->assertNoContent();
            $this->assertFalse($member->refresh()->requires_setup);
        } finally {
            File::deleteDirectory($storage);
        }
    }

    public function test_preview_mail_failure_removes_unusable_invitation_and_keeps_member_pending(): void
    {
        $this->app->instance(SendMemberInvitation::class, new class implements SendMemberInvitation
        {
            public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url, bool $team = false): string
            {
                throw new RuntimeException($url);
            }
        });
        $admin = $this->createPortalAdmin();
        $member = $this->pending();
        $this->actingAs($admin, 'web');

        $this->issue($member, 'email')->assertServiceUnavailable()
            ->assertDontSee('accept-invitation#')->assertDontSee('token=');
        $this->assertDatabaseMissing('member_invitations', ['user_id' => $member->id]);
        $this->assertTrue($member->refresh()->requires_setup);
        $this->assertDatabaseHas('audit_log', [
            'subject_id' => $member->id, 'causer_id' => $admin->id, 'event' => 'member_invitation.failed', 'properties->channel' => 'email',
        ]);
    }

    public function test_admins_active_members_legacy_disabled_members_and_non_fixture_addresses_cannot_be_invited(): void
    {
        $this->actingAs($this->createPortalAdmin(), 'web');

        foreach ([
            User::factory()->create(['is_admin' => true, 'is_disabled' => true, 'requires_setup' => true]),
            User::factory()->create(['is_disabled' => false, 'requires_setup' => true]),
            User::factory()->create(['is_disabled' => true]),
            $this->pending('member@example.invalid'),
        ] as $target) {
            $this->issue($target, 'link')->assertConflict();
        }
        $this->assertDatabaseCount('member_invitations', 0);
    }

    public function test_expiry_and_email_changes_leave_member_pending_and_unmodified(): void
    {
        $this->actingAs($this->createPortalAdmin(), 'web');
        $expired = $this->pending();
        $moved = $this->pending('second@example.test');
        $expiredToken = $this->token($this->issue($expired, 'link')->assertCreated()->json('data.url'));
        $movedToken = $this->token($this->issue($moved, 'link')->assertCreated()->json('data.url'));
        $moved->email = 'renamed@example.test';
        $moved->save();
        Auth::forgetGuards();
        $this->accept($movedToken)->assertUnprocessable()->assertJsonValidationErrors('token');
        $this->travel(31)->minutes();
        $this->accept($expiredToken)->assertUnprocessable()->assertJsonValidationErrors('token');
        $this->assertTrue($expired->refresh()->requires_setup);
        $this->assertTrue($moved->refresh()->requires_setup);
        $this->assertSame(2, AuditLog::query()->where('event', 'member_invitation.issued')->count());
    }

    public function test_routes_fail_closed_at_runtime_when_preview_disabled_or_in_production(): void
    {
        config(['auth.invitations.local_preview' => false]);
        $this->getJson(self::ORIGIN.'/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.member_invitation', false);
        config(['auth.invitations.local_preview' => true]);
        $this->app->instance('env', 'production');
        $this->getJson(self::ORIGIN.'/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.member_invitation', false);
    }

    public function test_configured_smtp_enables_the_manual_link_without_sending_email(): void
    {
        $origin = $this->configuredOrigin();
        $this->actingAs($this->createPortalAdmin(), 'web');
        $member = $this->pending('link-member@example.invalid');

        $this->getJson($origin.'/api/v1/users')->assertOk()
            ->assertJsonPath('meta.invitation_available', true)
            ->assertJsonPath('meta.invitation_email_available', true);
        Mail::shouldReceive('mailer')->never();
        $this->assertDatabaseMissing('member_invitations', ['user_id' => $member->id]);

        $link = $this->postJson($origin.'/api/v1/users/'.$member->id.'/invitation', ['channel' => 'link'], $this->configuredHeaders($origin))
            ->assertCreated()->assertJsonMissingPath('data.delivery')->json('data.url');
        $this->assertTrue(str_starts_with($link, $origin.'/qa-portal/accept-invitation#token='));
        Auth::forgetGuards();
        $this->postJson($origin.'/api/v1/auth/accept-invitation', [
            'token' => $this->token($link),
            'password' => self::PASSWORD,
            'password_confirmation' => self::PASSWORD,
        ], $this->configuredHeaders($origin))->assertNoContent();
        $this->assertFalse($member->refresh()->requires_setup);
        $this->assertFalse($member->is_admin);
        $this->assertGuest('web');
    }

    public function test_configured_invitation_rejects_legacy_global_mail_override_and_keeps_error_private(): void
    {
        $origin = $this->configuredOrigin();
        config(['mail.driver' => 'smtp']);
        $this->actingAs($this->createPortalAdmin(), 'web');
        $member = $this->pending();
        Mail::shouldReceive('mailer')->never();

        $this->getJson($origin.'/api/v1/users')->assertOk()
            ->assertJsonMissingPath('meta.invitation_available')
            ->assertHeaderMissing('Referrer-Policy');
        $this->postJson($origin.'/api/v1/users/'.$member->id.'/invitation', ['channel' => 'email'], $this->configuredHeaders($origin))
            ->assertNotFound()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertHeader('Referrer-Policy', 'no-referrer');
        $this->assertDatabaseCount('member_invitations', 0);
    }

    public function test_configured_email_uses_the_explicit_mailer_without_returning_a_url(): void
    {
        $origin = $this->configuredOrigin();
        config([
            'auth.invitations.mailer' => 'account-invitations',
            'mail.mailers.account-invitations.transport' => 'smtp',
            'mail.mailers.account-invitations.host' => 'override.example.test',
            'mail.mailers.account-invitations.port' => 587,
        ]);
        $mailer = Mockery::mock(Mailer::class);
        $mailer->shouldReceive('raw')->once()
            ->with(Mockery::on(fn (string $body): bool => str_contains($body, $origin.'/qa-portal/accept-invitation#token=')), Mockery::type('Closure'))
            ->andReturn(Mockery::mock(SentMessage::class));
        Mail::shouldReceive('mailer')->once()->with('account-invitations')->andReturn($mailer);
        $this->actingAs($this->createPortalAdmin(), 'web');
        $member = $this->pending('email-member@example.invalid');

        $this->getJson($origin.'/api/v1/users')->assertOk()->assertJsonPath('meta.invitation_email_available', true);
        $this->postJson($origin.'/api/v1/users/'.$member->id.'/invitation', ['channel' => 'email'], $this->configuredHeaders($origin))
            ->assertCreated()->assertJsonPath('data.delivery', 'email')->assertJsonMissingPath('data.url');
    }

    public function test_smtp_default_is_selected_without_an_invitation_override(): void
    {
        $origin = $this->configuredOrigin();
        $mailer = Mockery::mock(Mailer::class);
        $mailer->shouldReceive('raw')->once()
            ->with(Mockery::type('string'), Mockery::type('Closure'))
            ->andReturn(Mockery::mock(SentMessage::class));
        Mail::shouldReceive('mailer')->once()->with('smtp')->andReturn($mailer);
        $this->actingAs($this->createPortalAdmin(), 'web');
        $member = $this->pending('default-smtp@example.invalid');

        $this->getJson($origin.'/api/v1/users')->assertOk()
            ->assertJsonPath('meta.invitation_email_available', true);
        $this->postJson($origin.'/api/v1/users/'.$member->id.'/invitation', ['channel' => 'email'], $this->configuredHeaders($origin))
            ->assertCreated()->assertJsonPath('data.delivery', 'email')->assertJsonMissingPath('data.url');
    }

    public function test_non_smtp_and_invalid_smtp_configs_do_not_activate_invitations(): void
    {
        $origin = $this->configuredOrigin();
        $capabilities = $origin.'/api/v1/auth/capabilities';
        foreach (['log', 'array', 'failover', 'missing'] as $default) {
            config(['mail.default' => $default]);
            $this->getJson($capabilities)->assertOk()->assertJsonPath('data.member_invitation', false);
        }
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => '']);
        $this->getJson($capabilities)->assertOk()->assertJsonPath('data.member_invitation', false);
        config(['mail.mailers.smtp.url' => 'smtp://smtp.example.test:587?timeout=5']);
        $this->actingAs($this->createPortalAdmin(), 'web');
        $this->getJson($origin.'/api/v1/users')->assertOk()
            ->assertJsonPath('meta.invitation_email_available', true);
        config(['mail.mailers.smtp.url' => 'smtp://smtp.example.test:587?driver=log']);
        $this->getJson($capabilities)->assertOk()->assertJsonPath('data.member_invitation', false);
    }

    public function test_configured_mode_requires_the_canonical_https_origin(): void
    {
        $this->configuredOrigin();
        $this->getJson('http://portal.example.test/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.member_invitation', false);
        config(['app.url' => 'https://portal.example.test/path']);
        $this->getJson('https://portal.example.test/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.member_invitation', false);
        config(['app.url' => 'https://127.0.0.1']);
        $this->getJson('https://127.0.0.1/api/v1/auth/capabilities')->assertOk()->assertJsonPath('data.member_invitation', false);
    }

    private function configuredHeaders(string $origin): array
    {
        return [
            'Origin' => $origin,
            'X-XSRF-TOKEN' => $this->get($origin.'/api/v1/auth/csrf')->assertNoContent()
                ->getCookie('XSRF-TOKEN', false)->getValue(),
        ];
    }

    private function configuredOrigin(): string
    {
        $this->app->instance('env', 'production');
        config([
            'app.url' => 'https://portal.example.test',
            'mail.default' => 'smtp',
            'mail.mailers.smtp.host' => 'smtp.example.test',
            'mail.mailers.smtp.port' => 587,
            'auth.invitations.local_preview' => false,
        ]);

        return 'https://portal.example.test';
    }

    private function pending(string $email = 'pending@example.test'): User
    {
        return User::factory()->create(['email' => $email, 'is_disabled' => true, 'requires_setup' => true, 'email_verified_at' => null]);
    }

    private function issue(User $member, string $channel)
    {
        return $this->postJson(self::ORIGIN.'/api/v1/users/'.$member->id.'/invitation', ['channel' => $channel], ['Origin' => self::ORIGIN]);
    }

    private function token(#[SensitiveParameter] string $url, bool $team = false): string
    {
        parse_str((string) parse_url($url, PHP_URL_FRAGMENT), $fragment);

        return $fragment['token'];
    }

    private function accept(#[SensitiveParameter] string $token)
    {
        return $this->postJson(self::ORIGIN.'/api/v1/auth/accept-invitation', [
            'token' => $token,
            'password' => self::PASSWORD,
            'password_confirmation' => self::PASSWORD,
        ], ['Origin' => self::ORIGIN]);
    }
}
