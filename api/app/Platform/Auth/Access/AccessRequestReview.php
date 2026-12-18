<?php

namespace App\Platform\Auth\Access;

use App\Models\User;

final readonly class AccessRequestReview
{
    public const string CAPABILITY = PermissionCatalog::CHANGE_MEMBER_STATUS;

    public function __construct(private TeamPermissions $teams) {}

    public function allows(User $user, ?string $teamId): bool
    {
        return $teamId === null
            ? $user->can(self::CAPABILITY)
            : $this->teams->allows($user, $teamId, self::CAPABILITY);
    }
}
