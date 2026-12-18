<?php

namespace App\Platform\Notifications;

use App\Platform\Auth\Access\PlatformRoles;
use App\Support\PublicIds;
use DomainException;

final readonly class NotificationAudience
{
    private function __construct(
        public string $kind,
        public int|string|null $id = null,
        public ?string $teamId = null,
    ) {}

    public static function global(): self
    {
        return new self('global');
    }

    public static function team(string $teamId): self
    {
        return new self('team', teamId: $teamId);
    }

    public static function role(int $roleId, ?string $teamId = null): self
    {
        return new self('role', $roleId, $teamId);
    }

    public static function user(string $userId, ?string $teamId = null): self
    {
        return new self('user', $userId, $teamId);
    }

    public function validateTeamScope(bool $teams): void
    {
        if ($this->teamId !== null && (! $teams || ! PublicIds::valid($this->teamId))) {
            throw new DomainException('A team audience requires an installed team scope.');
        }
        if ($this->kind === 'role' && $teams && $this->teamId === null
            && ! PlatformRoles::registered()->whereKey($this->id)->exists()) {
            throw new DomainException('A role audience requires an explicit team in teams mode.');
        }
    }
}
