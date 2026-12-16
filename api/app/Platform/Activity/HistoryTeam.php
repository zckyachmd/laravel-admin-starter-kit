<?php

namespace App\Platform\Activity;

use App\Models\Team;
use Illuminate\Http\Request;

final class HistoryTeam
{
    public static function id(Request $request): ?int
    {
        $team = $request->attributes->get(Team::class);

        abort_if($request->route('team') !== null && ! $team instanceof Team, 404);

        return $team instanceof Team ? (int) $team->getKey() : null;
    }
}
