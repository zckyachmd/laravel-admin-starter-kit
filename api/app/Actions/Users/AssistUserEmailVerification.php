<?php

namespace App\Actions\Users;

use App\Actions\Account\ManageAccountEmail;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use Illuminate\Support\Facades\RateLimiter;

final readonly class AssistUserEmailVerification
{
    public const string AUDIT_EVENT = 'user_email_verification_requested';

    public function __construct(
        private ManageAccountEmail $email,
        private PortalPermissions $permissions,
        private AuditLogWriter $audit,
    ) {}

    public function eligible(User $actor, User $target): bool
    {
        return ! $target->is($actor) && ! $target->is_admin && ! $target->is_disabled && ! $target->requires_setup
            && ! $this->permissions->hasPlatformRole($target)
            && $this->email->canRequestInitialVerification($target);
    }

    public function handle(string $actorId, string $targetId, string $requestId, ?string $reason = null): void
    {
        $connection = (new User)->getConnection();
        $connection->transaction(function () use ($connection, $actorId, $targetId, $requestId, $reason): void {
            $accounts = User::query()->whereKey([$actorId, $targetId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            $target = $accounts->get($targetId);
            abort_unless($actor !== null && $this->permissions->allows($actor, PermissionCatalog::RESEND_USER_VERIFICATION), 403);
            abort_if($target === null, 404);
            abort_unless($this->eligible($actor, $target), 409);

            // This budget is per recipient, even when different authorized operators assist.
            $key = 'user-verification:recipient:'.$targetId;
            abort_if(RateLimiter::tooManyAttempts($key, 1), 429, headers: [
                'Retry-After' => (string) max(1, RateLimiter::availableIn($key)),
            ]);

            // Unlike the account's generic "resend", this checks the current mailbox under lock
            // and never sends to a pending replacement. The owner still has to verify the proof.
            $this->email->requestRegistrationVerification($target, $requestId);
            $reason = UserSecurityActionReason::sanitize($reason);
            $this->audit->record($connection, $actorId, $targetId, self::AUDIT_EVENT, 'User email verification requested',
                properties: ['request_id' => $requestId] + ($reason === null ? [] : ['reason' => $reason]));
            RateLimiter::hit($key, 60);
        }, attempts: 3);
    }
}
