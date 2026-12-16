<?php

namespace Tests\Feature\Mail;

use App\Platform\Mail\TransactionalMessage;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Mime\Email;
use Tests\TestCase;

final class TransactionalMessageTest extends TestCase
{
    /** @return array<string, array{TransactionalMessage, string, string, string, string}> */
    public static function messages(): array
    {
        return [
            'verification English' => [TransactionalMessage::AccountEmail, 'en', 'Confirm your email address', 'Confirm email address', '/account?section=profile#verify-email=synthetic'],
            'verification Indonesian' => [TransactionalMessage::AccountEmail, 'id', 'Konfirmasi alamat email', 'Konfirmasi alamat email', '/account?section=profile#verify-email=synthetic'],
            'recovery English' => [TransactionalMessage::PasswordRecovery, 'en', 'Reset your password', 'Reset password', '/reset-password#email=fixture%40example.test&token=synthetic'],
            'recovery Indonesian' => [TransactionalMessage::PasswordRecovery, 'id', 'Atur ulang kata sandi', 'Atur ulang kata sandi', '/reset-password#email=fixture%40example.test&token=synthetic'],
            'invitation English' => [TransactionalMessage::TeamInvitation, 'en', 'You’ve been invited to join a team', 'Review invitation', '/accept-team-invitation#token=synthetic'],
            'invitation Indonesian' => [TransactionalMessage::TeamInvitation, 'id', 'Anda diundang bergabung ke tim', 'Lihat undangan', '/accept-team-invitation#token=synthetic'],
        ];
    }

    #[DataProvider('messages')]
    public function test_localized_multipart_mail_preserves_the_link_and_safely_renders_brand(
        TransactionalMessage $message, string $locale, string $subject, string $action, string $path,
    ): void {
        app()->setLocale($locale);
        $brand = 'Studio "North" & <Fixture>';
        config(['app.public_name' => $brand]);
        $url = 'https://portal.example.test'.$path;
        $transport = new ArrayTransport;
        Mail::mailer('smtp')->setSymfonyTransport($transport);
        self::assertNotNull($message->send('smtp', 'fixture@example.test', $url));

        $mail = $transport->messages()->sole()->getOriginalMessage();
        self::assertInstanceOf(Email::class, $mail);
        self::assertSame($subject, $mail->getSubject());
        self::assertSame('fixture@example.test', $mail->getTo()[0]->getAddress());
        $html = (string) $mail->getHtmlBody();
        $text = (string) $mail->getTextBody();
        self::assertStringContainsString('<html lang="'.$locale.'">', $html);
        self::assertStringContainsString('Studio &quot;North&quot; &amp; &lt;Fixture&gt;', $html);
        self::assertStringNotContainsString($brand, $html);
        self::assertSame(1, substr_count($html, '<a href="'));
        self::assertStringContainsString('href="'.e($url).'"', $html);
        self::assertStringContainsString(e($url).'</p>', $html);
        self::assertStringContainsString($action.'</a>', $html);
        self::assertStringNotContainsString('<img', $html);
        self::assertStringNotContainsString('<script', $html);
        self::assertStringContainsString($brand, $text);
        self::assertStringContainsString($action.':', $text);
        self::assertStringContainsString("\n".$url."\n", $text);
    }
}
