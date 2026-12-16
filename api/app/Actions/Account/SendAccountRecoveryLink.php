<?php

namespace App\Actions\Account;

use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Mail\TransactionalMessage;
use App\Platform\PortalPaths;
use RuntimeException;
use SensitiveParameter;

final class SendAccountRecoveryLink
{
    public function __construct(private RecoverAdminCredentials $credentials) {}

    public function handle(#[SensitiveParameter] string $email): void
    {
        $mailer = RecoveryAvailability::deliveryMailer();
        if ($mailer === null) {
            throw new RuntimeException('Configured recovery mail is unavailable.');
        }

        $issued = $this->credentials->issue($email);
        if ($issued === null) {
            return;
        }

        $link = config('app.url').PortalPaths::path('reset-password').'#'.http_build_query([
            'email' => $issued['email'],
            'token' => $issued['token'],
        ], encoding_type: PHP_QUERY_RFC3986);

        if (TransactionalMessage::PasswordRecovery->send($mailer, $issued['email'], $link) === null) {
            throw new RuntimeException('Configured recovery mail was not accepted by the transport.');
        }
    }
}
