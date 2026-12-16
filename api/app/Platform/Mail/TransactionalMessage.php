<?php

namespace App\Platform\Mail;

use Illuminate\Mail\Message;
use Illuminate\Mail\SentMessage;
use Illuminate\Support\Facades\Mail;
use SensitiveParameter;

enum TransactionalMessage: string
{
    case AccountEmail = 'account_email';
    case PasswordRecovery = 'password_recovery';
    case TeamInvitation = 'team_invitation';

    public function send(string $mailer, #[SensitiveParameter] string $recipient, #[SensitiveParameter] string $url): ?SentMessage
    {
        $locale = app()->getLocale() === 'id' ? 'id' : 'en';
        $copy = __('mail.'.$this->value, locale: $locale);
        $brand = config()->string('app.public_name');

        return Mail::mailer($mailer)->send(
            ['html' => 'mail.layouts.default', 'text' => 'mail.layouts.default-text'],
            ['brand' => $brand, 'copy' => $copy, 'locale' => $locale, 'url' => $url,
                'fallback' => __('mail.fallback', locale: $locale), 'logo' => self::logo()],
            fn (Message $message) => $message->to($recipient)->subject($copy['subject']),
        );
    }

    private static function logo(): ?string
    {
        // Fixed deployment asset only. Never request a remote logo or embed SVG.
        $path = resource_path('mail/brand.png');
        if (! is_file($path) || ! is_readable($path)) {
            return null;
        }

        $logo = @file_get_contents($path, length: 32_769);
        if ($logo === false || strlen($logo) > 32_768) {
            return null;
        }

        $size = @getimagesizefromstring($logo);

        return $size !== false && $size[2] === IMAGETYPE_PNG && $size[0] === $size[1]
            && $size[0] > 0 && $size[0] <= 512 ? $logo : null;
    }
}
