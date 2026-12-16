<?php

namespace App\Actions\Teams;

use App\Platform\Mail\TransactionalMessage;
use SensitiveParameter;

final class SendConfiguredTeamInvitation implements SendTeamInvitation
{
    public function handle(#[SensitiveParameter] string $email, #[SensitiveParameter] string $url): string
    {
        $mailer = InvitationAvailability::deliveryMailer();
        abort_if($mailer === null, 503, __('invitations.unavailable'));

        $message = TransactionalMessage::TeamInvitation->send($mailer, $email, $url);
        abort_if($message === null, 503, __('invitations.unavailable'));

        return 'email';
    }
}
