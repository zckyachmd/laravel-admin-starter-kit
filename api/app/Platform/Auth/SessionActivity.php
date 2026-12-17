<?php

namespace App\Platform\Auth;

use Illuminate\Database\Query\Builder;

final class SessionActivity
{
    public static function active(Builder $sessions): Builder
    {
        return $sessions->where('last_activity', '>=', now()->subMinutes((int) config('session.lifetime'))->timestamp);
    }
}
