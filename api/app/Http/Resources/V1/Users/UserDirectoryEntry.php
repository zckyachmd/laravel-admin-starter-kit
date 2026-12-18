<?php

namespace App\Http\Resources\V1\Users;

use App\Models\Team;
use App\Models\User;
use Carbon\CarbonInterface;

final class UserDirectoryEntry
{
    /** @return array{id: string, name: string, email: string} */
    public static function identity(User $user): array
    {
        return [
            'id' => $user->public_id,
            'name' => $user->name,
            'email' => $user->email,
        ];
    }

    /** @return array<string, mixed> */
    public static function listing(User $user, ?string $platformRole, bool $showTeams, bool $canChangeStatus): array
    {
        $lastLogin = $user->getAttribute('last_login_at');
        $lastSeen = $user->getAttribute('last_seen_at');

        return [
            ...self::identity($user),
            'platform_role' => $platformRole,
            'created_at' => $user->created_at?->toISOString(),
            'last_login_at' => $lastLogin instanceof CarbonInterface ? $lastLogin->toISOString() : null,
            'last_seen_at' => $lastSeen instanceof CarbonInterface ? $lastSeen->toISOString() : null,
            'is_admin' => $user->is_admin,
            'is_disabled' => $user->is_disabled,
            ...($showTeams ? ['teams' => $user->teams->map(static fn (Team $team): array => ['id' => $team->public_id, 'name' => $team->name])->all()] : []),
            ...($canChangeStatus ? ['status_revision' => $user->status_revision, 'security' => [
                'email_verified' => (bool) $user->getAttribute('email_verified'),
                'passkey_configured' => (bool) $user->getAttribute('passkeys_exists'),
                'totp_configured' => (bool) $user->getAttribute('totp_configured'),
            ]] : []),
            ...($user->requires_setup ? ['requires_setup' => true] : []),
        ];
    }
}
