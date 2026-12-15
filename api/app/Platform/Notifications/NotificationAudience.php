<?php

namespace App\Platform\Notifications;

final readonly class NotificationAudience
{
    private function __construct(
        public string $kind,
        public ?int $id = null,
        public ?int $teamId = null,
    ) {}

    public static function global(): self
    {
        return new self('global');
    }

    public static function team(int $teamId): self
    {
        return new self('team', teamId: $teamId);
    }

    public static function role(int $roleId, ?int $teamId = null): self
    {
        return new self('role', $roleId, $teamId);
    }

    public static function user(int $userId): self
    {
        return new self('user', $userId);
    }
}
