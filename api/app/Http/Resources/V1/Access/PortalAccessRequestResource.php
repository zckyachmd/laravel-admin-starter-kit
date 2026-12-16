<?php

namespace App\Http\Resources\V1\Access;

use App\Models\PortalAccessRequest;
use App\Models\User;

final class PortalAccessRequestResource
{
    /** @return array{id: int, status: 'pending'|'resolved', reason: string, requested_at: string, resolved_at: string|null, team_id?: int, team_name?: string|null} */
    public static function own(PortalAccessRequest $request): array
    {
        return [
            'id' => $request->id,
            ...($request->team_id === null ? [] : ['team_id' => $request->team_id, 'team_name' => $request->team?->name]),
            'status' => $request->resolved_at === null ? 'pending' : 'resolved',
            'reason' => $request->reason,
            'requested_at' => $request->requested_at->toISOString(),
            'resolved_at' => $request->resolved_at?->toISOString(),
        ];
    }

    public static function forAdmin(PortalAccessRequest $request): array
    {
        $user = $request->user;
        abort_unless($user instanceof User, 500);

        return self::own($request) + ['user' => ['id' => $user->id, 'name' => $user->name, 'email' => $user->email]];
    }
}
