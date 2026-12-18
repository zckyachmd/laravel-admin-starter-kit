<?php

namespace App\Support;

use App\Models\Team;
use App\Models\User;

final class PublicIds
{
    public const PATTERN = '[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';

    public static function valid(string $value): bool
    {
        return preg_match('/\A'.self::PATTERN.'\z/', $value) === 1;
    }

    public static function userKey(string $value): int
    {
        abort_unless(self::valid($value), 404);

        return User::query()->where('public_id', $value)->firstOrFail(['id'])->id;
    }

    public static function teamKey(string $value): ?int
    {
        if (! self::valid($value) || config('permission.teams') !== true) {
            return null;
        }

        return Team::query()->active()->where('public_id', $value)->first(['id'])?->id;
    }
}
