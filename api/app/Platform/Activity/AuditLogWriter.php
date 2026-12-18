<?php

namespace App\Platform\Activity;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Database\Connection;
use LogicException;
use Spatie\Activitylog\Actions\LogActivityAction;

final readonly class AuditLogWriter
{
    public const string LOG_NAME = 'portal_audit';

    public function __construct(private LogActivityAction $log) {}

    /**
     * Call inside the transaction with event-specific, allowlisted fields.
     *
     * @param  array<string, mixed>  $attributeChanges
     * @param  array<string, mixed>  $properties
     */
    public function record(
        Connection $connection,
        ?string $actorId,
        ?string $subjectUserId,
        string $event,
        string $description,
        array $attributeChanges = [],
        array $properties = [],
        ?string $teamId = null,
    ): AuditLog {
        if ($connection->transactionLevel() < 1) {
            throw new LogicException('Portal audit must be written inside the business transaction.');
        }

        $userType = (new User)->getMorphClass();
        $record = new AuditLog;
        $record->setConnection($connection->getName());
        $record->fill([
            'log_name' => self::LOG_NAME,
            'team_id' => $teamId,
            'event' => $event,
            'causer_type' => $actorId === null ? null : $userType,
            'causer_id' => $actorId,
            'subject_type' => $subjectUserId === null ? null : $userType,
            'subject_id' => $subjectUserId,
            'attribute_changes' => $attributeChanges === [] ? null : $attributeChanges,
            'properties' => $properties === [] ? null : $properties,
        ]);

        $saved = $this->log->execute($record, $description);

        if (! $saved instanceof AuditLog || ! $saved->exists) {
            throw new LogicException($description.' audit record was not written.');
        }

        return $saved;
    }
}
