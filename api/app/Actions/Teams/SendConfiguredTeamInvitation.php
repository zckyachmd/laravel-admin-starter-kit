<?php

namespace App\Actions\Teams;

use App\Platform\Auth\InvitationAvailability;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Mail;
use SensitiveParameter;

final class SendConfiguredTeamInvitation implements SendTeamInvitation
{
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url): string
    {
        $mailer = InvitationAvailability::deliveryMailer();
        abort_if($mailer === null, 503, __('invitations.unavailable'));

        $message = Mail::mailer($mailer)->raw(
            __('invitations.team_email_body', ['url' => $url]),
            fn (Message $message) => $message->to($email)->subject(__('invitations.team_email_subject')),
        );
        abort_if($message === null, 503, __('invitations.unavailable'));

        return 'email';
    }
}
