<?php

namespace App\Jobs\Auth;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Account\ManageAccountEmail;
use App\Platform\Mail\DeliveryLog;
use App\Platform\Mail\TransactionalMessage;
use App\Platform\PortalPaths;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use SensitiveParameter;
use Throwable;

final class DeliverAccountEmailVerification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const string QUEUE = 'account-email';

    public const int TIMEOUT = 30;

    public int $tries = 1;

    public int $timeout = self::TIMEOUT;

    public bool $failOnTimeout = true;

    public function __construct(
        private readonly string $userId,
        #[SensitiveParameter] private readonly string $token,
        private readonly string $origin,
        private readonly string $requestId,
        private readonly bool $initial = false,
    ) {}

    public function handle(ManageAccountEmail $email): void
    {
        $digest = hash('sha256', $this->token);
        try {
            $mailer = $this->origin === config('app.url') ? AccountEmailAvailability::configuredMailer() : null;
            $recipient = $mailer === null ? null : $email->deliveryRecipient($this->userId, $digest);
            if ($recipient === null) {
                $email->finishDelivery($this->userId, $digest, false);
                $this->outcome('skipped');

                return;
            }

            $link = $this->origin.($this->initial
                ? PortalPaths::path('login').'#verify-registration='
                : PortalPaths::path('account').'?section=profile#verify-email=').$this->token;
            $sent = TransactionalMessage::AccountEmail->send($mailer, $recipient, $link);
            $email->finishDelivery($this->userId, $digest, $sent !== null);
            $this->outcome($sent === null ? 'failed' : 'accepted');
        } catch (Throwable) {
            // Neither a provider exception nor queue payload contents belong in logs.
            // An ambiguous SMTP result may have sent the message; keep its committed
            // proof valid until expiry (or until the user requests another link).
            $this->outcome('failed');
        }
    }

    private function outcome(string $outcome): void
    {
        DeliveryLog::record('account.email.delivery', $this->requestId, $outcome);
    }
}
