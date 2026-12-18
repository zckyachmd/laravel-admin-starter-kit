<?php

namespace App\Support;

use DateTimeZone;

final class DisplayTimeZone
{
    public static function configured(): string
    {
        return self::valid(config('app.display_timezone')) ?? 'Asia/Jakarta';
    }

    public static function valid(mixed $value): ?string
    {
        return is_string($value) && in_array($value, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true)
            ? $value : null;
    }
}
