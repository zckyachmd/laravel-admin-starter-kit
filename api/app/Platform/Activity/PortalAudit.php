<?php

namespace App\Platform\Activity;

use App\Models\AuditLog;
use App\Models\User;
use LogicException;
use Spatie\Activitylog\Actions\LogActivityAction;

final readonly class PortalAudit
{
    public const string LOG_NAME = 'portal_audit';

    public const string PUSH_PREFERENCE_CHANGED = 'web_push_preference_changed';

    public const string PORTAL_SETTING_CHANGED = 'portal_setting_changed';

    public const array PORTAL_SETTING_FIELDS = ['member_invitations', 'role_definitions', 'role_assignments'];

    public function __construct(private LogActivityAction $log) {}

    public function webPushPreferenceChanged(User $actor, bool $before, bool $after, string $requestId): void
    {
        $this->write($actor, $actor, self::PUSH_PREFERENCE_CHANGED, 'web_push_enabled', $before, $after, $requestId,
            'Web push preference');
    }

    public function portalSettingChanged(User $actor, string $field, bool $before, bool $after, string $requestId): void
    {
        if (! in_array($field, self::PORTAL_SETTING_FIELDS, true)) {
            throw new LogicException('Portal setting is not allowlisted for audit.');
        }

        $this->write($actor, null, self::PORTAL_SETTING_CHANGED, $field, $before, $after, $requestId, 'Portal setting');
    }

    private function write(User $actor, ?User $subject, string $event, string $field, bool $before, bool $after, string $requestId, string $label): void
    {
        if ($before === $after) {
            return;
        }

        $record = new AuditLog;
        $record->setConnection($actor->getConnectionName());
        if ($record->getConnection()->transactionLevel() < 1) {
            throw new LogicException('Portal audit must be written inside the business transaction.');
        }

        $record->fill([
            'log_name' => self::LOG_NAME,
            'event' => $event,
            'attribute_changes' => ['old' => [$field => $before], 'attributes' => [$field => $after]],
            'properties' => ['request_id' => $requestId],
        ]);
        $record->causer()->associate($actor);

        if ($subject !== null) {
            $record->subject()->associate($subject);
        }

        $saved = $this->log->execute($record, $label.' changed');

        if (! $saved instanceof AuditLog || ! $saved->exists) {
            throw new LogicException($label.' audit record was not written.');
        }
    }
}
