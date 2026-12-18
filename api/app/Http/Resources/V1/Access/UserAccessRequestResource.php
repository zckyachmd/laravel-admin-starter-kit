<?php

namespace App\Http\Resources\V1\Access;

use App\Models\User;
use App\Models\UserAccessRequest;

final class UserAccessRequestResource
{
    /** @return array{id: int, status: 'pending'|'resolved', reason: string, requested_at: string, resolved_at: string|null, team_id?: string|null, team_name?: string|null} */
    public static function own(UserAccessRequest $request): array
    {
        return [
            'id' => $request->id,
            ...($request->team_id === null ? [] : ['team_id' => $request->team?->id, 'team_name' => $request->team?->name]),
            'status' => $request->resolved_at === null ? 'pending' : 'resolved',
            'reason' => $request->reason,
            'requested_at' => $request->requested_at->toISOString(),
            'resolved_at' => $request->resolved_at?->toISOString(),
        ];
    }

    public static function forAdmin(UserAccessRequest $request): array
    {
        $user = $request->user;
        abort_unless($user instanceof User, 500);

        return self::own($request) + ($request->team_id !== null ? [
            'decision' => $request->getAttribute('decision'),
            'decision_reason' => $request->getAttribute('decision_reason'),
        ] : []) + ['user' => [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'email_verified' => $user->hasVerifiedEmail(),
        ]];
    }
}
