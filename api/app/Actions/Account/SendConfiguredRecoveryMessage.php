<?php

namespace App\Actions\Account;

use App\Http\Middleware\RequireRecoveryContext;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Mail;
use RuntimeException;
use SensitiveParameter;

final class SendConfiguredRecoveryMessage implements SendRecoveryMessage
{
    public function __invoke(#[SensitiveParameter] string $email, #[SensitiveParameter] string $link): void
    {
        $mailer = RequireRecoveryContext::deliveryMailer();
        if (! RequireRecoveryContext::configured() || $mailer === null) {
            throw new RuntimeException('Configured recovery mail is unavailable.');
        }

        $sent = Mail::mailer($mailer)->raw(
            __('recovery.email_body', ['url' => $link]),
            fn (Message $message) => $message->to($email)->subject(__('recovery.email_subject')),
        );

        if ($sent === null) {
            throw new RuntimeException('Configured recovery mail was not accepted by the transport.');
        }
    }
}
