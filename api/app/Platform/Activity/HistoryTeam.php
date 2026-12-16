<?php

namespace App\Platform\Activity;

use App\Models\Team;
use Illuminate\Http\Request;

final class HistoryTeam
{
    public static function id(Request $request): ?int
    {
        $team = $request->attributes->get(Team::class);

        return $team instanceof Team ? (int) $team->getKey() : null;
    }
}
