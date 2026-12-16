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
            ['html' => 'mail.transactional', 'text' => 'mail.transactional-text'],
            ['brand' => $brand, 'copy' => $copy, 'locale' => $locale, 'url' => $url,
                'fallback' => __('mail.fallback', locale: $locale)],
            fn (Message $message) => $message->to($recipient)->subject($copy['subject']),
        );
    }
}
