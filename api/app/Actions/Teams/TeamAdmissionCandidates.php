<?php

namespace App\Actions\Teams;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

final class TeamAdmissionCandidates
{
    /** @return Builder<User> */
    public static function query(string $teamId, string $actorId, bool $requireVerified = true): Builder
    {
        return User::query()->where('users.id', '!=', $actorId)
            ->where('users.is_disabled', false)->where('users.requires_setup', false)
            ->when($requireVerified, fn (Builder $query) => $query->whereNotNull('users.email_verified_at'))
            ->whereDoesntHave('teams', fn (Builder $teams) => $teams->whereKey($teamId));
    }

    public static function emailHint(string $email): string
    {
        [$local, $domain] = array_pad(explode('@', $email, 2), 2, '');

        return mb_substr($local, 0, 1).'•••@'.mb_substr($domain, 0, 1).'•••';
    }
}
