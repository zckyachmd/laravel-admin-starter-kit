<?php

namespace App\Actions\Access;

use App\Models\PortalAccessRequest;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\TotpContext;
use App\Platform\Notifications\NotificationAudience;
use App\Platform\Notifications\PortalNotificationType;
use App\Platform\Notifications\SendPortalNotification;
use Illuminate\Database\UniqueConstraintViolationException;

final class ManagePortalAccessRequests
{
    public function __construct(
        private readonly SendPortalNotification $notifications,
        private readonly AuditLogWriter $auditLog,
    ) {}

    public function authorizeRequester(User $user): void
    {
        abort_if($user->is_disabled || $user->requires_setup, 403);
        // A missing/degraded access catalog is not a confirmed policy denial.
        abort_unless(app(PortalPermissions::class)->adminRoleHasPortalAccess(), 503);
        abort_if($user->can('access-admin'), 403);
    }

    public function submit(User $user, string $reason): PortalAccessRequest
    {
        $userId = $user->id;
        $verifiedFingerprint = TotpContext::fingerprint($user);
        $connection = (new PortalAccessRequest)->getConnection();
        try {
            return $connection->transaction(function () use ($connection, $userId, $reason, $verifiedFingerprint): PortalAccessRequest {
                $account = User::query()->lockForUpdate()->findOrFail($userId);
                abort_unless(hash_equals($verifiedFingerprint, TotpContext::fingerprint($account)), 401);
                $this->authorizeRequester($account);

                abort_if(PortalAccessRequest::query()->where('pending_user_id', $userId)->exists(), 409);
                $now = now('UTC');
                $entry = new PortalAccessRequest;
                $entry->user_id = $userId;
                $entry->pending_user_id = $userId;
                $entry->reason = $reason;
                $entry->requested_at = $now;
                abort_unless($entry->save(), 500);
                $this->auditLog->record(
                    $connection, $userId, $userId, 'portal_access_request.submitted',
                    'Portal access request submitted', properties: ['access_request_id' => $entry->id],
                );

                $this->notifications->send(PortalNotificationType::AccessRequestSubmitted, NotificationAudience::global());

                return $entry;
            }, attempts: 3);
        } catch (UniqueConstraintViolationException) {
            abort(409);
        }
    }

    public function resolve(int $actorId, int $requestId): PortalAccessRequest
    {
        $connection = (new PortalAccessRequest)->getConnection();

        return $connection->transaction(function () use ($connection, $actorId, $requestId): PortalAccessRequest {
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_unless($actor?->can(PermissionCatalog::CHANGE_MEMBER_STATUS), 403);

            $entry = PortalAccessRequest::query()->lockForUpdate()->findOrFail($requestId);
            abort_if($entry->pending_user_id === null, 409);
            $now = now('UTC');
            $entry->pending_user_id = null;
            $entry->resolved_at = $now;
            abort_unless($entry->save(), 500);
            $this->auditLog->record(
                $connection, $actorId, $entry->user_id, 'portal_access_request.resolved',
                'Portal access request resolved', properties: ['access_request_id' => $entry->id],
            );

            return $entry->load('user:id,name,email');
        }, attempts: 3);
    }
}
