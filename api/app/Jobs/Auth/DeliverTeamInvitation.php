<?php

namespace App\Jobs\Auth;

use App\Actions\Auth\SendMemberInvitation;
use App\Actions\Teams\ManageTeamInvitations;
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

    public function __construct(
        private readonly int $invitationId,
        #[SensitiveParameter] private readonly string $email,
        #[SensitiveParameter] private readonly string $token,
    ) {}

    public function handle(ManageTeamInvitations $invitations, SendMemberInvitation $send): void
    {
        $origin = $invitations->deliveryOrigin($this->invitationId, $this->email, $this->token);
        if ($origin === null) {
            return;
        }

        try {
            $send->handle($this->email, $origin.PortalPaths::path('accept-team-invitation').'#token='.$this->token, team: true);
        } catch (\Throwable) {
            // Never include an SMTP transaction, recipient, or link in queue failure details.
            throw new \RuntimeException('Team invitation delivery failed.');
        }
    }
}
