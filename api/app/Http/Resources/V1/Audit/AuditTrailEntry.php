<?php

namespace App\Http\Resources\V1\Audit;

use App\Actions\Users\AssistUserEmailVerification;
use App\Actions\Users\DisableUserSignInFactor;
use App\Enums\UserSecurityFactor;
use App\Actions\Users\EndUserSessions;
use App\Enums\UserStatusReason;
use App\Models\AuditLog;
use App\Platform\Activity\SettingsAudit;

final class AuditTrailEntry
{
    private const array TEAM_EVENTS = [
        'team_role_created', 'team_role_updated', 'team_role_assignment_changed', 'team_member_removed',
        'team_invitation_issued', 'team_invitation_accepted', 'team_invitation_declined', 'team_member_added', 'team_directory_observed',
    ];

    // Wire allowlist includes the retired field for historical entries only.
    private const array INSTANCE_SETTING_FIELDS = ['team_invitations', 'member_invitations', 'team_direct_add', 'role_definitions', 'role_assignments'];

    public const array EVENTS = [
        ...self::TEAM_EVENTS,
        SettingsAudit::PUSH_PREFERENCE_CHANGED,
        SettingsAudit::PORTAL_SETTING_CHANGED,
        'console_user_created',
        'console_user_two_factor_reset',
        'account_two_factor_disabled',
        'admin_role_granted',
        'portal_role_assignment_changed',
        'portal_role_definition_created',
        'portal_role_definition_updated',
        'user_status_changed',
        AssistUserEmailVerification::AUDIT_EVENT,
        DisableUserSignInFactor::AUDIT_EVENT,
        EndUserSessions::AUDIT_EVENT,
        'member_invitation.issued',
        'member_invitation.failed',
        'member_invitation.accepted',
        'portal_access_request.submitted',
        'portal_access_request.resolved',
    ];

    /** @return array<string, mixed>|null */
    public function project(AuditLog $entry, string $userClass, bool $mayReadUserStatusReason = false, bool $mayReadUserRecoveryReason = false, bool $mayReadSessionEndReason = false): ?array
    {
        $event = $entry->event;
        if (in_array($event, self::TEAM_EVENTS, true) && filter_var($entry->getAttribute('team_id'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false) {
            return null;
        }
        $actor = self::userId($entry->causer_type, $entry->causer_id, $userClass);
        $subject = self::userId($entry->subject_type, $entry->subject_id, $userClass);
        $noActor = $entry->causer_type === null && $entry->causer_id === null;
        $noSubject = $entry->subject_type === null && $entry->subject_id === null;

        $definition = in_array($event, ['portal_role_definition_created', 'portal_role_definition_updated', 'team_role_created', 'team_role_updated'], true);
        $subjectless = $definition || in_array($event, [SettingsAudit::PORTAL_SETTING_CHANGED, 'team_invitation_issued', 'team_invitation_declined', 'team_directory_observed'], true);
        if ($subjectless ? ! $noSubject : $subject === null) {
            return null;
        }

        $allowsNoActor = in_array($event, [
            'team_invitation_declined',
            'console_user_created',
            'member_invitation.issued', 'member_invitation.failed', 'member_invitation.accepted',
            'portal_access_request.resolved',
        ], true);

        if (($actor === null && ! ($noActor && $allowsNoActor)) || $entry->created_at === null) {
            return null;
        }

        $more = match ($event) {
            SettingsAudit::PUSH_PREFERENCE_CHANGED => $subject === $actor
                ? $this->booleanDiff($entry, ['web_push_enabled']) : null,
            SettingsAudit::PORTAL_SETTING_CHANGED => $this->booleanDiff($entry, self::INSTANCE_SETTING_FIELDS),
            'admin_role_granted' => $this->booleanDiff($entry, ['is_admin']),
            AssistUserEmailVerification::AUDIT_EVENT => $actor !== $subject && $entry->getAttribute('team_id') === null ? [] : null,
            DisableUserSignInFactor::AUDIT_EVENT => $actor !== $subject && $entry->getAttribute('team_id') === null
                ? $this->userFactorRecovery($entry, $mayReadUserRecoveryReason) : null,
            EndUserSessions::AUDIT_EVENT => $actor !== $subject && $entry->getAttribute('team_id') === null
                ? $this->userSessionsEnded($entry, $mayReadSessionEndReason) : null,
            'user_status_changed' => $this->userStatusDiff($entry, $mayReadUserStatusReason),
            'console_user_created' => $this->consoleCreation($entry, $actor),
            'console_user_two_factor_reset' => [],
            'account_two_factor_disabled' => $actor === $subject ? [] : null,
            'team_invitation_issued' => $this->teamInvitationIssuer($entry),
            'team_invitation_accepted' => $actor === $subject ? [] : null,
            'team_invitation_declined' => $noActor ? [] : null,
            'team_member_added', 'team_directory_observed' => [],
            'team_role_created', 'team_role_updated' => $this->teamRoleDefinition($entry),
            'team_role_assignment_changed' => $this->teamRoleAssignment($entry),
            'team_member_removed' => data_get($entry->attribute_changes, 'old.member') === true
                && data_get($entry->attribute_changes, 'attributes.member') === false
                ? ['field' => 'member', 'before' => true, 'after' => false] : null,
            'portal_role_assignment_changed' => $this->roleAssignment($entry),
            'portal_role_definition_created', 'portal_role_definition_updated' => $this->roleDefinition($entry),
            'member_invitation.issued', 'member_invitation.failed' => $this->invitationChannel($entry),
            'member_invitation.accepted' => $noActor ? $this->invitationChannel($entry) : null,
            'portal_access_request.submitted' => $actor === $subject ? $this->accessRequest($entry) : null,
            'portal_access_request.resolved' => $this->accessRequest($entry),
            default => null,
        };
        if ($more === null) {
            return null;
        }

        $identity = $definition
            ? ['actor_id' => $actor]
            : ['actor_id' => $actor, 'subject_user_id' => $subject];

        return $identity + [
            'event' => $event,
            'occurred_at' => $entry->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
        ] + $more;
    }

    private static function userId(?string $type, mixed $id, string $userClass): ?int
    {
        if ($type !== $userClass || (! is_int($id) && ! is_string($id))) {
            return null;
        }

        $number = filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);

        return $number === false ? null : $number;
    }

    /** @param list<string> $fields
     * @return array{field: string, before: bool, after: bool}|null
     */
    private function booleanDiff(AuditLog $entry, array $fields): ?array
    {
        foreach ($fields as $field) {
            $before = data_get($entry->attribute_changes, 'old.'.$field);
            $after = data_get($entry->attribute_changes, 'attributes.'.$field);
            if (is_bool($before) && is_bool($after) && $before !== $after) {
                return ['field' => $field, 'before' => $before, 'after' => $after];
            }
        }

        return null;
    }

    /** @return array{field: string, before: bool, after: bool, reason?: string, reason_detail?: string}|null */
    private function userStatusDiff(AuditLog $entry, bool $mayReadReason): ?array
    {
        $diff = $this->booleanDiff($entry, ['is_disabled']);
        if ($diff === null || ! $mayReadReason || $entry->getAttribute('team_id') !== null) {
            return $diff;
        }

        return $diff + (UserStatusReason::published($entry->getProperty('reason'), $entry->getProperty('reason_detail')) ?? []);
    }

    /** @return array{factor: string, sessions_revoked: int, reason?: string, reason_detail?: string}|null */
    private function userFactorRecovery(AuditLog $entry, bool $mayReadReason): ?array
    {
        $factor = $entry->getProperty('factor');
        $count = $entry->getProperty('sessions_revoked');
        if (! is_string($factor) || UserSecurityFactor::tryFrom($factor) === null || ! is_int($count) || $count < 0) {
            return null;
        }

        return ['factor' => $factor, 'sessions_revoked' => $count]
            + ($mayReadReason ? UserStatusReason::published($entry->getProperty('reason'), $entry->getProperty('reason_detail')) ?? [] : []);
    }

    /** @return array{sessions_ended: int, reason?: string}|null */
    private function userSessionsEnded(AuditLog $entry, bool $mayReadReason): ?array
    {
        $count = $entry->getProperty('sessions_ended');
        if (! is_int($count) || $count < 0) {
            return null;
        }

        $note = $mayReadReason ? EndUserSessions::publishableReason($entry->getProperty('reason')) : null;

        return ['sessions_ended' => $count] + ($note === null ? [] : ['reason' => $note]);
    }

    /** @return array{first_admin: bool}|null */
    private function consoleCreation(AuditLog $entry, ?int $actor): ?array
    {
        $first = $entry->getProperty('first_admin');

        return is_bool($first) && ($actor !== null || $first) ? ['first_admin' => $first] : null;
    }

    /** @return array{role_id: int, assigned: bool}|null */
    private function roleAssignment(AuditLog $entry): ?array
    {
        $role = $entry->getProperty('role_id');
        $assigned = data_get($entry->attribute_changes, 'attributes.assigned');

        return is_int($role) && $role > 0 && is_bool($assigned) ? ['role_id' => $role, 'assigned' => $assigned] : null;
    }

    /** @return array{role_id: int, name_changed: bool, permissions_changed: bool, field: 'permission_count', before: ?int, after: int}|null */
    private function roleDefinition(AuditLog $entry): ?array
    {
        $role = $entry->getProperty('role_id');
        $nameChanged = $entry->getProperty('name_changed');
        $permissionsChanged = $entry->getProperty('permissions_changed');
        $before = data_get($entry->attribute_changes, 'old.permission_count');
        $after = data_get($entry->attribute_changes, 'attributes.permission_count');
        $created = $entry->event === 'portal_role_definition_created';

        if (! is_int($role) || $role < 1 || ! is_bool($nameChanged) || ! is_bool($permissionsChanged)
            || ! is_int($after) || $after < 0 || ($created ? $before !== null : (! is_int($before) || $before < 0))) {
            return null;
        }

        return [
            'role_id' => $role, 'name_changed' => $nameChanged, 'permissions_changed' => $permissionsChanged,
            'field' => 'permission_count', 'before' => $before, 'after' => $after,
        ];
    }

    /** @return array{issuer_scope: 'instance'|'team'}|null */
    private function teamInvitationIssuer(AuditLog $entry): ?array
    {
        $scope = $entry->getProperty('issuer_scope');

        return $scope === 'instance' || $scope === 'team' ? ['issuer_scope' => $scope] : null;
    }

    /** @return array{role_id: int, assigned: bool}|null */
    private function teamRoleAssignment(AuditLog $entry): ?array
    {
        $assignment = $this->roleAssignment($entry);

        return $assignment !== null && data_get($entry->attribute_changes, 'old.assigned') === ! $assignment['assigned']
            ? $assignment : null;
    }

    /** @return array{role_id: int, name_changed: bool, permissions_changed: bool, field: 'permission_count', before: ?int, after: int}|null */
    private function teamRoleDefinition(AuditLog $entry): ?array
    {
        $role = $entry->getProperty('role_id');
        $old = data_get($entry->attribute_changes, 'old');
        $beforeName = data_get($entry->attribute_changes, 'old.name');
        $afterName = data_get($entry->attribute_changes, 'attributes.name');
        $before = data_get($entry->attribute_changes, 'old.permissions');
        $after = data_get($entry->attribute_changes, 'attributes.permissions');
        $created = $entry->event === 'team_role_created';

        if (! is_int($role) || $role < 1 || ! is_string($afterName) || $afterName === ''
            || ! $this->permissionList($after)
            || ($created ? $old !== [] : (! is_string($beforeName) || $beforeName === '' || ! $this->permissionList($before)))) {
            return null;
        }

        return [
            'role_id' => $role,
            'name_changed' => ! $created && $beforeName !== $afterName,
            'permissions_changed' => ! $created && $before !== $after,
            'field' => 'permission_count',
            'before' => $created ? null : count($before),
            'after' => count($after),
        ];
    }

    /** @phpstan-assert-if-true list<string> $value */
    private function permissionList(mixed $value): bool
    {
        return is_array($value) && array_is_list($value)
            && array_all($value, static fn (mixed $permission): bool => is_string($permission) && $permission !== '');
    }

    /** @return array{channel?: 'email'|'link'}|null */
    private function invitationChannel(AuditLog $entry): ?array
    {
        $channel = $entry->getProperty('channel');

        return match ($channel) {
            'email', 'link' => ['channel' => $channel],
            null => [],
            default => null,
        };
    }

    /** @return array{access_request_id: int}|null */
    private function accessRequest(AuditLog $entry): ?array
    {
        $id = $entry->getProperty('access_request_id');

        return is_int($id) && $id > 0 ? ['access_request_id' => $id] : null;
    }
}
