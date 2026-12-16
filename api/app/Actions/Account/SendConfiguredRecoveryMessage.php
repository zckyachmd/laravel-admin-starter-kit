<?php

namespace App\Actions\Account;

use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Mail\TransactionalMessage;
use RuntimeException;
use SensitiveParameter;

final class SendConfiguredRecoveryMessage implements SendRecoveryMessage
{
    public function __invoke(#[SensitiveParameter] string $email, #[SensitiveParameter] string $link): void
    {
        $mailer = RecoveryAvailability::deliveryMailer();
        if (! RecoveryAvailability::configured() || $mailer === null) {
            throw new RuntimeException('Configured recovery mail is unavailable.');
        }

        $sent = TransactionalMessage::PasswordRecovery->send($mailer, $email, $link);

        if ($sent === null) {
            throw new RuntimeException('Configured recovery mail was not accepted by the transport.');
        }
    }
}
