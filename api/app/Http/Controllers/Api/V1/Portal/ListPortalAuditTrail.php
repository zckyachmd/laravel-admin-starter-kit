<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\PortalAudit;
use Illuminate\Http\JsonResponse;

final class ListPortalAuditTrail
{
    private const int LIMIT = 50;

    private const array EVENTS = [
        PortalAudit::PUSH_PREFERENCE_CHANGED,
        PortalAudit::PORTAL_SETTING_CHANGED,
        'console_user_created',
        'console_user_two_factor_reset',
        'admin_role_granted',
        'portal_role_assignment_changed',
        'portal_role_definition_created',
        'portal_role_definition_updated',
        'user_status_changed',
        'member_invitation.issued',
        'member_invitation.failed',
        'member_invitation.accepted',
        'portal_access_request.submitted',
        'portal_access_request.resolved',
    ];

    public function __invoke(): JsonResponse
    {
        $userClass = (new User)->getMorphClass();
        $entries = AuditLog::query()
            ->where('log_name', PortalAudit::LOG_NAME)
            ->whereIn('event', self::EVENTS)
            ->whereNotNull('created_at')
            ->orderByDesc('created_at')->orderByDesc('id')
            ->select(['id', 'event', 'causer_type', 'causer_id', 'subject_type', 'subject_id', 'attribute_changes', 'properties', 'created_at'])
            ->lazy(self::LIMIT + 1);

        $data = [];
        foreach ($entries as $entry) {
            $row = $this->project($entry, $userClass);
            if ($row === null) {
                continue;
            }
            if (count($data) === self::LIMIT) {
                return response()->json(['data' => $data, 'has_more' => true]);
            }
            $data[] = $row;
        }

        return response()->json(['data' => $data, 'has_more' => false]);
    }

    /** @return array<string, mixed>|null */
    private function project(AuditLog $entry, string $userClass): ?array
    {
        $event = $entry->event;
        $actor = self::userId($entry->causer_type, $entry->causer_id, $userClass);
        $subject = self::userId($entry->subject_type, $entry->subject_id, $userClass);
        $noActor = $entry->causer_type === null && $entry->causer_id === null;
        $noSubject = $entry->subject_type === null && $entry->subject_id === null;

        $definition = in_array($event, ['portal_role_definition_created', 'portal_role_definition_updated'], true);
        $subjectless = $definition || $event === PortalAudit::PORTAL_SETTING_CHANGED;
        if ($subjectless ? ! $noSubject : $subject === null) {
            return null;
        }

        $allowsNoActor = in_array($event, [
            'console_user_created',
            'member_invitation.issued', 'member_invitation.failed', 'member_invitation.accepted',
            'portal_access_request.resolved',
        ], true);

        if (($actor === null && ! ($noActor && $allowsNoActor)) || $entry->created_at === null) {
            return null;
        }

        $more = match ($event) {
            PortalAudit::PUSH_PREFERENCE_CHANGED => $subject === $actor
                ? $this->booleanDiff($entry, ['web_push_enabled']) : null,
            PortalAudit::PORTAL_SETTING_CHANGED => $this->booleanDiff($entry, PortalAudit::PORTAL_SETTING_FIELDS),
            'admin_role_granted' => $this->booleanDiff($entry, ['is_admin']),
            'user_status_changed' => $this->booleanDiff($entry, ['is_disabled']),
            'console_user_created' => $this->consoleCreation($entry, $actor),
            'console_user_two_factor_reset' => [],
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
