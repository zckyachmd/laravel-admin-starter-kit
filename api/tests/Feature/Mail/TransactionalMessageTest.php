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
            'verification English' => [TransactionalMessage::AccountEmail, 'en', 'Verify your email address', 'Verify email address', '/account?section=profile#verify-email=synthetic'],
            'verification Indonesian' => [TransactionalMessage::AccountEmail, 'id', 'Verifikasi alamat email', 'Verifikasi email', '/account?section=profile#verify-email=synthetic'],
            'recovery English' => [TransactionalMessage::PasswordRecovery, 'en', 'Reset your password', 'Reset password', '/reset-password#email=fixture%40example.test&token=synthetic'],
            'recovery Indonesian' => [TransactionalMessage::PasswordRecovery, 'id', 'Atur ulang kata sandi', 'Atur ulang kata sandi', '/reset-password#email=fixture%40example.test&token=synthetic'],
            'invitation English' => [TransactionalMessage::TeamInvitation, 'en', 'You’re invited to join a team', 'Review invitation', '/accept-team-invitation#token=synthetic'],
            'invitation Indonesian' => [TransactionalMessage::TeamInvitation, 'id', 'Undangan untuk bergabung ke tim', 'Lihat undangan', '/accept-team-invitation#token=synthetic'],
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
        self::assertStringContainsString('margin:0 0 12px;color:#18181b', $html);
        self::assertStringContainsString('background-color:#202024;color:#fff', $html);
        self::assertStringContainsString('@media (prefers-color-scheme: dark)', $html);
        self::assertStringContainsString('border-color:#36383f !important', $html);
        self::assertCount(1, $mail->getAttachments());
        $logo = $mail->getAttachments()[0];
        self::assertSame('image', $logo->getMediaType());
        self::assertSame('png', $logo->getMediaSubtype());
        self::assertSame(file_get_contents(resource_path('mail/brand.png')), $logo->getBody());
        self::assertStringContainsString('src="cid:'.$logo->getContentId().'"', $html);
        self::assertStringNotContainsString('src="http', $html);
        self::assertStringNotContainsString('cid:', $text);
        $mime = $mail->toString();
        self::assertStringContainsString('Content-Disposition: inline', $mime);
        self::assertStringContainsString('Content-Type: text/plain', $mime);
        self::assertStringNotContainsString('<script', $html);
        self::assertStringContainsString($brand, $text);
        self::assertStringContainsString($action.':', $text);
        self::assertStringContainsString("\n".$url."\n", $text);
    }

    public function test_template_can_render_the_brand_name_without_an_image(): void
    {
        $html = view('mail.layouts.default', [
            'locale' => 'en',
            'brand' => 'Fixture',
            'copy' => __('mail.account_email', locale: 'en'),
            'url' => 'https://portal.example.test/account?section=profile#verify-email=synthetic',
            'fallback' => __('mail.fallback', locale: 'en'),
            'logo' => null,
        ])->render();

        self::assertStringContainsString('>Fixture</td>', $html);
        self::assertStringNotContainsString('<img', $html);
        self::assertSame(1, substr_count($html, '<a href="'));
    }
}
