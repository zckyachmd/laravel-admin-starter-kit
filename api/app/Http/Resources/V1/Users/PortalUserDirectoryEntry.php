<?php

namespace App\Http\Resources\V1\Users;

use App\Models\User;

final class PortalUserDirectoryEntry
{
    /** @return array{id: int, name: string, email: string, requires_setup?: true} */
    public static function identity(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            ...($user->requires_setup ? ['requires_setup' => true] : []),
        ];
    }
}
