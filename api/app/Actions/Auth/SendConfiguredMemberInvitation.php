<?php

namespace App\Actions\Auth;

use App\Platform\Auth\InvitationAvailability;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Mail;
use SensitiveParameter;

final class SendConfiguredMemberInvitation implements SendMemberInvitation
{
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url, bool $team = false): string
    {
        $mailer = InvitationAvailability::deliveryMailer();
        abort_if($mailer === null, 503, __('invitations.unavailable'));

        $message = Mail::mailer($mailer)->raw(
            __($team ? 'invitations.team_email_body' : 'invitations.email_body', ['url' => $url]),
            fn (Message $message) => $message->to($email)->subject(__($team ? 'invitations.team_email_subject' : 'invitations.email_subject')),
        );
        abort_if($message === null, 503, __('invitations.unavailable'));

        return 'email';
    }
}
