<?php

namespace App\Actions\Users;

use App\Enums\UserSecurityFactor;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\PasskeyContext;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Auth\SessionInvalidation;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\UserFactorRecoveryNotice;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Facades\Session;
use Laravel\Fortify\Fortify;
use SensitiveParameter;

final readonly class DisableUserSignInFactor
{
    public const string AUDIT_EVENT = 'user_sign_in_factor_disabled';

    public function __construct(
        private PortalPermissions $permissions,
        private SensitiveActionProof $proof,
        private AuditLogWriter $audit,
        private UserFactorRecoveryApprovals $approvals,
        private UserFactorRecoveryNotice $notices,
    ) {}

    public function availableFor(User $actor): bool
    {
        return config('auth.access.user_factor_recovery_enabled') === true
            && $this->permissions->allows($actor, PermissionCatalog::RECOVER_USER_SIGN_IN)
            && $this->hasUsableAuthenticator($actor)
            && config('cache.default') === 'database'
            && config('cache.stores.database.driver') === 'database'
            && (config('cache.stores.database.connection') ?? config('database.default')) === $actor->getConnection()->getName()
            && $this->databaseSessions($actor);
    }

    public function eligible(User $actor, User $target, UserSecurityFactor $factor): bool
    {
        if ($target->is($actor) || $target->is_admin || $target->is_disabled || $target->requires_setup
            || $this->permissions->hasPlatformRole($target) || ! $target->can(PermissionCatalog::MANAGE_OWN_ACCOUNT)
            || password_get_info((string) $target->getAuthPassword())['algoName'] !== 'bcrypt') {
            return false;
        }

        $hasTotp = $this->proof->requiresAuthenticator($target);

        return match ($factor) {
            UserSecurityFactor::Passkeys => $this->hasUsableAuthenticator($target) && $target->passkeys()->exists(),
            UserSecurityFactor::Totp => $hasTotp && PasskeyContext::enabled() && $target->passkeys()->exists(),
        };
    }

    public function handle(
        string $actorId,
        string $targetId,
        UserSecurityFactor $factor,
        string $approvalId,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] string $code,
        string $requestId,
        string $reason,
        string $detail,
    ): void {
        $connection = (new User)->getConnection();
        $connection->transaction(function () use ($connection, $actorId, $targetId, $factor, $approvalId, $password, $code, $requestId, $reason, $detail): void {
            // Match the account writers: lock users in ID order before touching credentials or sessions.
            $accounts = User::query()->whereKey([$actorId, $targetId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            abort_unless($actor !== null && $this->permissions->allows($actor, PermissionCatalog::RECOVER_USER_SIGN_IN), 403);
            abort_unless($this->availableFor($actor), 503);

            $target = $accounts->get($targetId);
            abort_if($target === null, 404);
            abort_unless($this->eligible($actor, $target, $factor), 409);
            $this->approvals->consume($actor, $target, $factor, $approvalId);
            $this->proof->verify($actor, $password, $code);

            if ($factor === UserSecurityFactor::Passkeys) {
                abort_if($target->passkeys()->delete() === 0, 409);
            } else {
                $target->forceFill([
                    'two_factor_secret' => null,
                    'two_factor_confirmed_at' => null,
                    'two_factor_recovery_codes' => null,
                ]);
            }

            $target->mfa_revision++;
            $target->setRememberToken(null);
            abort_unless($target->save(), 500);
            $sessions = SessionInvalidation::delete($connection->table(config('session.table'))->where('user_id', $targetId));

            $this->audit->record($connection, $actorId, $targetId, self::AUDIT_EVENT, 'User sign-in factor disabled', properties: [
                'factor' => $factor->value,
                'request_id' => $requestId,
                'reason' => $reason,
                'reason_detail' => $detail,
                'sessions_revoked' => $sessions,
            ]);
            $this->notices->record($target, NotificationType::UserFactorRecoveryCompleted);
        }, attempts: 3);
    }

    private function databaseSessions(User $actor): bool
    {
        return config('session.driver') === 'database'
            && (config('session.connection') ?? config('database.default')) === $actor->getConnection()->getName()
            && Session::getHandler() instanceof DatabaseSessionHandler;
    }

    private function hasUsableAuthenticator(User $account): bool
    {
        if (! is_string($account->two_factor_secret) || $account->two_factor_secret === '' || $account->two_factor_confirmed_at === null) {
            return false;
        }
        try {
            $secret = Fortify::currentEncrypter()->decrypt($account->two_factor_secret);
        } catch (DecryptException) {
            return false;
        }

        return is_string($secret) && preg_match('/\A[A-Z2-7]{16,128}={0,6}\z/D', $secret) === 1;
    }
}
