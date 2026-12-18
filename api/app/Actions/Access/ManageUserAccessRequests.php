<?php

namespace App\Actions\Access;

use App\Actions\Teams\AddTeamMember;
use App\Actions\Teams\TeamAdministratorGuard;
use App\Models\Team;
use App\Models\User;
use App\Models\UserAccessRequest;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\AccessRequestReview;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Auth\TotpContext;
use App\Platform\Installation\InstallationState;
use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\NotificationType;
use App\Platform\Notifications\SendNotification;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Validation\ValidationException;
use SensitiveParameter;

final class ManageUserAccessRequests
{
    public function __construct(
        private readonly SendNotification $notifications,
        private readonly AuditLogWriter $auditLog,
        private readonly TeamPermissions $teamPermissions,
        private readonly AccessRequestReview $review,
    ) {}

    public function authorizeRequester(User $user): void
    {
        $this->authorizeAccount($user);
        // A missing/degraded access catalog is not a confirmed policy denial.
        abort_unless(app(PortalPermissions::class)->adminRoleHasPortalAccess(), 503);
        abort_unless($this->requestEligibility($user) === 'eligible', 403);
    }

    public function canRequestInstance(User $user): bool
    {
        return app(PortalPermissions::class)->adminRoleHasPortalAccess() && $this->requestEligibility($user) === 'eligible';
    }

    public function authorizeAccount(User $user): void
    {
        abort_if($user->is_disabled || $user->requires_setup, 403);
    }

    public function teamsAvailable(): bool
    {
        $state = InstallationState::read();

        return config('permission.teams') === true && config('auth.access.team_requests_allowed') === true
            && $state?->permission_teams === true
            && $state->permission_catalog_ready_at !== null;
    }

    public function enforcesTeamEligibility(): bool
    {
        return $this->teamsAvailable() || (config('permission.teams') === true
            && config('auth.access.team_workspace_enabled') === true);
    }

    /** @return 'eligible'|'waiting_for_role'|'already_assigned' */
    public function requestEligibility(User $user): string
    {
        if ($user->can('access-admin')) {
            return 'already_assigned';
        }

        if (! $this->enforcesTeamEligibility()) {
            return 'eligible';
        }

        if ($this->teamPermissions->hasActiveMembership($user)) {
            return $this->teamPermissions->allowsInAnyTeam($user, PermissionCatalog::ACCESS)
                ? 'already_assigned' : 'waiting_for_role';
        }

        return $this->teamPermissions->hasActiveRoleAssignment($user) ? 'already_assigned' : 'eligible';
    }

    /** @param list<string> $teamIds
     * @return list<UserAccessRequest>
     */
    public function submit(User $user, string $reason, array $teamIds = []): array
    {
        abort_if($teamIds !== [] && ! $this->teamsAvailable(), 404);
        sort($teamIds);
        $userId = $user->id;
        $verifiedFingerprint = TotpContext::fingerprint($user);
        $connection = (new UserAccessRequest)->getConnection();
        try {
            return $connection->transaction(function () use ($connection, $userId, $reason, $teamIds, $verifiedFingerprint): array {
                // Invitations and role writes also take team rows before account rows.
                $teams = $teamIds === [] ? collect() : Team::query()->active()->whereKey($teamIds)
                    ->orderBy('id')->lockForUpdate()->get();
                $account = User::query()->lockForUpdate()->findOrFail($userId);
                abort_unless(hash_equals($verifiedFingerprint, TotpContext::fingerprint($account)), 401);
                $this->authorizeAccount($account);
                if ($teamIds === []) {
                    $this->authorizeRequester($account);
                } else {
                    abort_unless($this->teamsAvailable(), 404);
                    abort_unless($this->requestEligibility($account) === 'eligible', 403);
                    if ($teams->count() !== count($teamIds)) {
                        throw ValidationException::withMessages(['team_ids' => 'One or more selected teams do not accept this access request.']);
                    }
                }

                $scopeKeys = $teamIds === [] ? ['application'] : $teamIds;
                abort_if(UserAccessRequest::query()->whereIn('scope_key', $scopeKeys)
                    ->where('pending_user_id', $userId)->exists(), 409);
                $entries = [];
                $now = now('UTC');
                foreach ($scopeKeys as $scope) {
                    $teamId = $scope === 'application' ? null : $scope;
                    $entry = new UserAccessRequest;
                    $entry->team_id = $teamId;
                    $entry->scope_key = $scope;
                    $entry->user_id = $userId;
                    $entry->pending_user_id = $userId;
                    $entry->reason = $reason;
                    $entry->requested_at = $now;
                    abort_unless($entry->save(), 500);
                    if ($teamId !== null) {
                        $entry->setRelation('team', $teams->firstWhere('id', $teamId));
                    }
                    $this->auditLog->record(
                        $connection, $userId, $userId, 'portal_access_request.submitted', 'Portal access request submitted',
                        properties: ['access_request_id' => $entry->id], teamId: $teamId,
                    );
                    $entries[] = $entry;
                }

                if ($teamIds === []) {
                    $this->notifications->send(NotificationType::AccessRequestSubmitted, NotificationAudience::global());
                }

                return $entries;
            }, attempts: 3);
        } catch (UniqueConstraintViolationException) {
            abort(409);
        }
    }

    public function canApprove(User $actor, string $teamId): bool
    {
        return $actor->hasVerifiedEmail() && $this->review->allows($actor, $teamId)
            && $this->teamPermissions->allows($actor, $teamId, PermissionCatalog::INVITE_MEMBER)
            && app(TeamAdministratorGuard::class)->holdsCompleteRole($teamId, $actor);
    }

    public function decide(string $actorId, int $requestId, string $teamId, string $decision, ?string $reason,
        #[SensitiveParameter] string $password, #[SensitiveParameter] ?string $code): UserAccessRequest
    {
        $connection = (new UserAccessRequest)->getConnection();

        return $connection->transaction(function () use ($connection, $actorId, $requestId, $teamId, $decision, $reason, $password, $code): UserAccessRequest {
            Team::query()->active()->lockForUpdate()->findOrFail($teamId);
            $entry = UserAccessRequest::query()->where('team_id', $teamId)->lockForUpdate()->findOrFail($requestId);
            $accounts = User::query()->whereKey([$actorId, $entry->user_id])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $accounts->get($actorId);
            abort_unless($actor instanceof User && $this->review->allows($actor, $teamId)
                && ($decision !== 'approved' || $this->canApprove($actor, $teamId)), 403);
            abort_if($entry->pending_user_id === null, 409);
            app(SensitiveActionProof::class)->verify($actor, $password, $code);
            if ($decision === 'approved') {
                $recipient = $accounts->get($entry->user_id);
                abort_unless($recipient instanceof User && ! $recipient->is_disabled && ! $recipient->requires_setup
                    && $recipient->hasVerifiedEmail(), 409);
                AddTeamMember::attach($teamId, $recipient);
            }
            $entry->forceFill(['pending_user_id' => null, 'resolved_at' => now('UTC'), 'decision' => $decision,
                'decision_reason' => $decision === 'rejected' ? $reason : null]);
            abort_unless($entry->save(), 500);
            $this->auditLog->record(
                $connection, $actorId, $entry->user_id, 'portal_access_request.'.$decision,
                $decision === 'approved' ? 'Team access request approved' : 'Team access request rejected',
                properties: ['access_request_id' => $entry->id], teamId: $teamId,
            );

            return $entry->load(['user:id,name,email,email_verified_at', 'team:id,name']);
        }, attempts: 3);
    }

    public function resolve(string $actorId, int $requestId, ?string $teamId = null): UserAccessRequest
    {
        $connection = (new UserAccessRequest)->getConnection();

        return $connection->transaction(function () use ($connection, $actorId, $requestId, $teamId): UserAccessRequest {
            if ($teamId !== null) {
                // Match submissions, invitations, and grants: lock the team before its accounts.
                Team::query()->active()->lockForUpdate()->findOrFail($teamId);
            }
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_unless($actor !== null && $this->review->allows($actor, $teamId), 403);

            $entry = UserAccessRequest::query()->where('team_id', $teamId)->lockForUpdate()->findOrFail($requestId);
            abort_if($entry->pending_user_id === null, 409);
            $now = now('UTC');
            $entry->pending_user_id = null;
            $entry->resolved_at = $now;
            abort_unless($entry->save(), 500);
            $this->auditLog->record(
                $connection, $actorId, $entry->user_id, 'portal_access_request.resolved',
                'Portal access request resolved', properties: ['access_request_id' => $entry->id], teamId: $teamId,
            );

            return $entry->load($teamId === null ? ['user:id,name,email,email_verified_at'] : ['user:id,name,email,email_verified_at', 'team:id,name']);
        }, attempts: 3);
    }
}
