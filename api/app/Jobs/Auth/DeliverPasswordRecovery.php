<?php

namespace App\Jobs\Auth;

use App\Actions\Account\SendAccountRecoveryLink;
use App\Http\Middleware\RequireRecoveryContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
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

    public function __construct(
        #[SensitiveParameter] private string $email,
        private int $expiresAt,
    ) {}

    public function handle(SendAccountRecoveryLink $send): void
    {
        if ($this->expiresAt <= now()->timestamp || ! RequireRecoveryContext::configured()) {
            return;
        }

        try {
            // Generate the token only here. It is never serialized to the queue or failed jobs.
            $send->handle($this->email);
        } catch (Throwable) {
            // A worker failure cannot change the guest response, expose the URL, or generate a retry.
            Log::warning('Account recovery delivery failed.');
        }
    }
}
