<?php

namespace App\Jobs\Auth;

use App\Actions\Teams\ManageTeamInvitations;
use App\Actions\Teams\SendTeamInvitation;
use App\Platform\Mail\DeliveryLog;
use App\Platform\PortalPaths;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use SensitiveParameter;

final class DeliverTeamInvitation implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const string QUEUE = 'team-invitations';

    public const int TIMEOUT = 30;

    public int $tries = 3;

    public int $timeout = self::TIMEOUT;

    private ?string $requestId = null;

    public function __construct(
        private readonly int $invitationId,
        #[SensitiveParameter] private readonly string $email,
        #[SensitiveParameter] private readonly string $token,
        ?string $requestId = null,
    ) {
        $this->requestId = $requestId;
    }

    public function handle(ManageTeamInvitations $invitations, SendTeamInvitation $send): void
    {
        try {
            $origin = $invitations->deliveryOrigin($this->invitationId, $this->email, $this->token);
            if ($origin === null) {
                $this->outcome('skipped');

                return;
            }

            $send->handle($this->email, $origin.PortalPaths::path('accept-team-invitation').'#token='.$this->token);
            $this->outcome('accepted');
        } catch (\Throwable) {
            // Never include an SMTP transaction, recipient, or link in queue failure details.
            $this->outcome('failed');
            throw new \RuntimeException('Team invitation delivery failed.');
        }
    }

    private function outcome(string $outcome): void
    {
        DeliveryLog::record('team.invitation.delivery', $this->requestId, $outcome);
    }
}
