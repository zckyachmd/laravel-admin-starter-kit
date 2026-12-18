<?php

namespace App\Actions\Users;

use App\Actions\Account\ManagePasskeys;
use App\Enums\UserSecurityFactor;
use App\Models\User;
use App\Models\UserFactorRecoveryRequest;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\UserFactorRecoveryNotice;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Str;
use SensitiveParameter;

final readonly class UserFactorRecoveryApprovals
{
    public const string AUDIT_EVENT = 'user_factor_recovery_requested';

    public function __construct(
        private PortalPermissions $permissions,
        private SensitiveActionProof $proof,
        private ManagePasskeys $passkeys,
        private UserFactorRecoveryNotice $notices,
        private AuditLogWriter $audit,
    ) {}

    public function start(string $actorId, string $targetId, UserSecurityFactor $factor, DisableUserSignInFactor $recovery, string $requestId, ?string $reason = null): UserFactorRecoveryRequest
    {
        $connection = (new User)->getConnection();

        return $connection->transaction(function () use ($actorId, $targetId, $factor, $recovery, $connection, $requestId, $reason): UserFactorRecoveryRequest {
            $accounts = User::query()->whereKey([$actorId, $targetId])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            abort_unless($actor !== null && $this->permissions->allows($actor, PermissionCatalog::RECOVER_USER_SIGN_IN), 403);
            abort_unless($recovery->availableFor($actor), 503);
            $target = $accounts->get($targetId);
            abort_if($target === null, 404);
            abort_unless($recovery->eligible($actor, $target, $factor), 409);

            $digest = $this->fingerprint($target);
            UserFactorRecoveryRequest::query()->where('target_id', $targetId)->where('expires_at', '<=', now())->delete();
            // On the target write lock, only one outstanding request for the same actor and method is useful.
            $live = UserFactorRecoveryRequest::query()->where('target_id', $targetId)
                ->where('actor_id', $actorId)->where('factor', $factor->value)->where('identity_digest', $digest)
                ->whereNull('consumed_at')->where('expires_at', '>', now())->first();
            if ($live !== null) {
                return $live;
            }

            $outstanding = UserFactorRecoveryRequest::query()->where('target_id', $targetId)
                ->whereNull('consumed_at')->where('expires_at', '>', now())
                ->orderBy('expires_at')->limit(3)->get(['expires_at']);
            if ($outstanding->count() === 3) {
                abort(429, headers: ['Retry-After' => (string) max(1, $outstanding->first()->expires_at->timestamp - now()->timestamp)]);
            }

            $request = UserFactorRecoveryRequest::query()->create([
                'id' => (string) Str::uuid7(),
                'actor_id' => $actorId,
                'target_id' => $targetId,
                'factor' => $factor,
                'identity_digest' => $digest,
                'expires_at' => now()->addMinutes(10),
            ]);
            $reason = UserSecurityActionReason::sanitize($reason);
            $this->audit->record($connection, $actorId, $targetId, self::AUDIT_EVENT, 'User factor recovery approval requested',
                properties: ['request_id' => $requestId, 'factor' => $factor->value] + ($reason === null ? [] : ['reason' => $reason]));
            $this->notices->record($target, NotificationType::UserFactorRecoveryRequested);

            return $request;
        }, attempts: 3);
    }

    public function status(User $actor, string $targetId, UserSecurityFactor $factor, string $id, DisableUserSignInFactor $recovery): UserFactorRecoveryRequest
    {
        abort_unless($this->permissions->allows($actor, PermissionCatalog::RECOVER_USER_SIGN_IN), 403);
        abort_unless($recovery->availableFor($actor), 503);
        $approval = UserFactorRecoveryRequest::query()->whereKey($id)
            ->where('actor_id', $actor->id)->where('target_id', $targetId)->where('factor', $factor->value)
            ->whereNull('consumed_at')->where('expires_at', '>', now())->first();
        abort_if($approval === null, 409);
        $target = User::query()->find($targetId);
        abort_unless($target !== null && $recovery->eligible($actor, $target, $factor)
            && hash_equals($approval->identity_digest, $this->fingerprint($target)), 409);

        return $approval;
    }

    public function approveWithTotp(User $holder, string $id, #[SensitiveParameter] string $password, #[SensitiveParameter] string $code): void
    {
        $this->withOwner($holder, $id, UserSecurityFactor::Passkeys, function (User $account) use ($password, $code): void {
            // Password and confirmed authenticator are independent of the passkeys being removed.
            abort_unless($this->proof->requiresAuthenticator($account), 409);
            $this->proof->verify($account, $password, $code);
        });
    }

    public function passkeyOptions(Session $session, User $holder, string $id): array
    {
        $request = $this->findForOwner($holder, $id, UserSecurityFactor::Totp);
        abort_unless(hash_equals($request->identity_digest, $this->fingerprint($holder)), 409);

        return $this->passkeys->options($session, $holder, 'verify', purpose: $id);
    }

    public function approveWithPasskey(Session $session, User $holder, string $id, #[SensitiveParameter] array $credential): void
    {
        $this->withOwner($holder, $id, UserSecurityFactor::Totp, function (User $account) use ($session, $id, $credential): void {
            $this->passkeys->complete($session, $account, 'verify', $credential, purpose: $id);
        });
    }

    /** Call only after locking the target, in the mutation transaction. */
    public function consume(User $actor, User $target, UserSecurityFactor $factor, string $id): void
    {
        $request = UserFactorRecoveryRequest::query()->whereKey($id)
            ->where('actor_id', $actor->id)->where('target_id', $target->id)->where('factor', $factor->value)
            ->whereNull('consumed_at')->where('expires_at', '>', now())->lockForUpdate()->first();
        abort_unless($request !== null && $request->approved_at !== null
            && hash_equals($request->identity_digest, $this->fingerprint($target)), 409);
        $request->consumed_at = now();
        abort_unless($request->save(), 500);
    }

    private function withOwner(User $holder, string $id, UserSecurityFactor $factor, callable $verify): void
    {
        $holder->getConnection()->transaction(function () use ($holder, $id, $factor, $verify): void {
            $account = User::query()->whereKey($holder->id)->lockForUpdate()->firstOrFail();
            $request = $this->findForOwner($account, $id, $factor, lock: true);
            abort_unless(hash_equals($request->identity_digest, $this->fingerprint($account)), 409);
            $verify($account);
            $request->approved_at = now();
            abort_unless($request->save(), 500);
        });
    }

    private function findForOwner(User $holder, string $id, UserSecurityFactor $factor, bool $lock = false): UserFactorRecoveryRequest
    {
        abort_unless(config('auth.access.user_factor_recovery_enabled') === true, 503);
        abort_unless(! $holder->is_disabled && ! $holder->requires_setup && $holder->can(PermissionCatalog::MANAGE_OWN_ACCOUNT), 403);
        $query = UserFactorRecoveryRequest::query()->whereKey($id)->where('target_id', $holder->id)->where('factor', $factor->value)
            ->whereNull('approved_at')->whereNull('consumed_at')->where('expires_at', '>', now());

        return ($lock ? $query->lockForUpdate() : $query)->firstOrFail();
    }

    private function fingerprint(User $user): string
    {
        $keyIds = $user->passkeys()->orderBy('id')->pluck('id')->all();

        return hash_hmac('sha256', json_encode([
            $user->id, $user->email, $user->getAuthPassword(), $user->two_factor_secret, $user->two_factor_confirmed_at,
            $user->mfa_revision, $keyIds,
        ], JSON_THROW_ON_ERROR), (string) config('app.key'));
    }
}
