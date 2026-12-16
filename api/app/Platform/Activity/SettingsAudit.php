<?php

namespace App\Platform\Activity;

use App\Models\User;
use LogicException;

final readonly class SettingsAudit
{
    public const string PUSH_PREFERENCE_CHANGED = 'web_push_preference_changed';

    public const string PORTAL_SETTING_CHANGED = 'portal_setting_changed';

    public const array PORTAL_SETTING_FIELDS = ['team_invitations', 'member_invitations', 'team_direct_add', 'role_definitions', 'role_assignments'];

    public function __construct(private AuditLogWriter $log) {}

    public function webPushPreferenceChanged(User $actor, bool $before, bool $after, string $requestId): void
    {
        $this->write($actor, $actor, self::PUSH_PREFERENCE_CHANGED, 'web_push_enabled', $before, $after, $requestId,
            'Web push preference');
    }

    public function instanceSettingChanged(User $actor, string $field, bool $before, bool $after, string $requestId): void
    {
        if (! in_array($field, self::PORTAL_SETTING_FIELDS, true)) {
            throw new LogicException('Instance setting is not allowlisted for audit.');
        }

        $this->write($actor, null, self::PORTAL_SETTING_CHANGED, $field, $before, $after, $requestId, 'Instance setting');
    }

    private function write(User $actor, ?User $subject, string $event, string $field, bool $before, bool $after, string $requestId, string $label): void
    {
        if ($before === $after) {
            return;
        }

        $this->log->record(
            $actor->getConnection(),
            $actor->id,
            $subject?->id,
            $event,
            $label.' changed',
            ['old' => [$field => $before], 'attributes' => [$field => $after]],
            ['request_id' => $requestId],
        );
    }
}
