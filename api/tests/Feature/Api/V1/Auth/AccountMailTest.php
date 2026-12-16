<?php

namespace Tests\Feature\Api\V1\Auth;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Teams\InvitationAvailability;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Mail\ConfiguredMailer;
use Illuminate\Http\Request;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

final class AccountMailTest extends TestCase
{
    public function test_one_default_smtp_mailer_enables_all_eligible_account_flows(): void
    {
        $origin = 'https://account.example.test';
        $request = Request::create($origin);
        config([
            'app.url' => $origin,
            'app.debug' => false,
            'session.secure' => true,
            'auth.account_email.enabled' => true,
            'auth.recovery.enabled' => true,
            'auth.recovery.queue_connection' => 'database',
            'auth.team_invitations.local_preview' => false,
            'mail.default' => 'smtp',
            'mail.mailers.smtp' => ['transport' => 'smtp', 'host' => 'mail.example.test', 'port' => 587],
        ]);

        self::assertSame('configured_mail', config('auth.recovery.delivery'));
        self::assertSame('smtp', AccountEmailAvailability::deliveryMailer($request));
        self::assertTrue(RecoveryAvailability::configured());
        self::assertTrue(InvitationAvailability::availableFor($request));

        config(['auth.account_email.enabled' => false]);
        self::assertNull(AccountEmailAvailability::deliveryMailer($request));
        self::assertTrue(RecoveryAvailability::configured());
        self::assertTrue(InvitationAvailability::availableFor($request));

        config(['auth.recovery.enabled' => false]);
        self::assertFalse(RecoveryAvailability::enabled());
        self::assertTrue(InvitationAvailability::availableFor($request));

        config(['mail.default' => 'log', 'auth.account_email.enabled' => true, 'auth.recovery.enabled' => true]);
        self::assertNull(AccountEmailAvailability::deliveryMailer($request));
        self::assertFalse(RecoveryAvailability::enabled());
        self::assertFalse(InvitationAvailability::availableFor($request));
    }

    /** @param array<string, mixed> $config */
    #[DataProvider('invalidConfigurations')]
    public function test_invalid_transport_configuration_fails_closed(array $config): void
    {
        config([
            'mail.default' => 'candidate',
            'mail.mailers.candidate' => ['transport' => 'smtp', 'host' => 'mail.example.test', 'port' => 587],
        ]);
        config($config);

        self::assertNull(ConfiguredMailer::mailer());
    }

    public static function invalidConfigurations(): array
    {
        return [
            'unknown' => [['mail.default' => 'unknown']],
            'log' => [['mail.default' => 'log']],
            'array' => [['mail.default' => 'array']],
            'sendmail' => [['mail.default' => 'sendmail']],
            'failover' => [['mail.default' => 'failover']],
            'round robin' => [['mail.default' => 'roundrobin']],
            'legacy' => [['mail.driver' => 'smtp']],
            'host' => [['mail.mailers.candidate.host' => 'not a hostname']],
            'port' => [['mail.mailers.candidate.port' => 65536]],
            'scheme' => [['mail.mailers.candidate.scheme' => 'https']],
            'empty DSN' => [['mail.mailers.candidate.url' => '']],
            'missing DSN host' => [['mail.mailers.candidate.url' => 'smtp:///']],
            'wrong DSN scheme' => [['mail.mailers.candidate.url' => 'log://mail.example.test']],
            'no Postmark key' => [['mail.mailers.candidate.transport' => 'postmark', 'services.postmark.key' => null]],
        ];
    }

    public function test_valid_default_smtp_dsn_and_configured_named_adapter_are_supported(): void
    {
        config([
            'mail.default' => 'smtp',
            'mail.mailers.smtp.url' => 'smtp://mail.example.test:587',
        ]);
        self::assertSame('smtp', ConfiguredMailer::mailer());

        config(['mail.default' => 'postmark', 'services.postmark.key' => 'synthetic-test-key']);
        self::assertSame('postmark', ConfiguredMailer::mailer());

        config(['mail.default' => 'ses']);
        self::assertSame('ses', ConfiguredMailer::mailer());
    }
}
