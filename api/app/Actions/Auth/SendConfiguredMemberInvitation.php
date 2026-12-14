<?php

namespace App\Actions\Auth;

use App\Http\Middleware\RequireInvitationContext;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Mail;
use SensitiveParameter;

final class SendConfiguredMemberInvitation implements SendMemberInvitation
{
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url): string
    {
        $mailer = RequireInvitationContext::deliveryMailer();
        abort_if($mailer === null, 503, __('invitations.unavailable'));

        $message = Mail::mailer($mailer)->raw(
            __('invitations.email_body', ['url' => $url]),
            fn (Message $message) => $message->to($email)->subject(__('invitations.email_subject')),
        );
        abort_if($message === null, 503, __('invitations.unavailable'));

        return 'email';
    }
}
