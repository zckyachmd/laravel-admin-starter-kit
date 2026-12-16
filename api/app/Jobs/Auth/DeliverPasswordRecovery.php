<?php

namespace App\Jobs\Auth;

use App\Actions\Account\SendAccountRecoveryLink;
use App\Platform\Auth\RecoveryAvailability;
use App\Platform\Mail\DeliveryLog;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use SensitiveParameter;
use Throwable;

final class DeliverPasswordRecovery implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const QUEUE = 'password-recovery';

    public const TIMEOUT = 30;

    public int $tries = 1;

    public int $timeout = self::TIMEOUT;

    public bool $failOnTimeout = true;

    private ?string $requestId = null;

    public function __construct(
        #[SensitiveParameter] private string $email,
        private int $expiresAt,
        ?string $requestId = null,
    ) {
        $this->requestId = $requestId;
    }

    public function handle(SendAccountRecoveryLink $send): void
    {
        if ($this->expiresAt <= now()->timestamp || ! RecoveryAvailability::configured()) {
            $this->outcome('skipped');

            return;
        }

        try {
            // Generate the token only here. It is never serialized to the queue or failed jobs.
            $send->handle($this->email);
            $this->outcome('processed');
        } catch (Throwable) {
            // A worker failure cannot change the guest response, expose the URL, or generate a retry.
            $this->outcome('failed');
        }
    }

    private function outcome(string $outcome): void
    {
        DeliveryLog::record('account.recovery.delivery', $this->requestId, $outcome);
    }
}
