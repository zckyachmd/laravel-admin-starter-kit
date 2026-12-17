<?php

namespace Database\Factories;

use App\Enums\UserStatusReason;
use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Development\LocalUsersDemo;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<AuditLog> */
final class AuditLogFactory extends Factory
{
    protected $model = AuditLog::class;

    public function definition(): array
    {
        return [
            'log_name' => LocalUsersDemo::HISTORY_LOG,
            'event' => LocalUsersDemo::HISTORY_EVENT,
            'description' => 'Synthetic QA status history; no account change was made',
            'causer_type' => null,
            'causer_id' => null,
            'team_id' => null,
        ];
    }

    public function demoStatus(User $subject, bool $disabled): static
    {
        return $this->state([
            'subject_type' => $subject->getMorphClass(),
            'subject_id' => $subject->id,
            'attribute_changes' => [
                'old' => ['is_disabled' => ! $disabled], 'attributes' => ['is_disabled' => $disabled],
            ],
            'properties' => [
                'reason' => UserStatusReason::Other->value,
                'reason_detail' => $disabled ? '[QA demo fixture] Example account deactivation.' : '[QA demo fixture] Example account reactivation.',
            ],
        ]);
    }
}
