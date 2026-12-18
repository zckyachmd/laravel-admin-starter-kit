<?php

namespace App\Support;

use App\Models\Team;
use Illuminate\Database\Connection;
use Illuminate\Contracts\Database\Query\Expression;

final class PublicIds
{
    public const PATTERN = '[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';

    public static function valid(string $value): bool
    {
        return preg_match('/\A'.self::PATTERN.'\z/', $value) === 1;
    }

    /** Compare a native UUID column to a mixed-type morph ID without casting legacy data to UUID. */
    public static function asText(Connection $connection, string $column): Expression
    {
        $wrapped = $connection->getQueryGrammar()->wrap($column);
        $type = $connection->getDriverName() === 'mysql' ? 'CHAR' : 'TEXT';

        return $connection->raw("CAST({$wrapped} AS {$type})");
    }

    public static function userKey(string $value): string
    {
        abort_unless(self::valid($value), 404);

        return $value;
    }

    public static function teamKey(string $value): ?string
    {
        if (! self::valid($value) || config('permission.teams') !== true) {
            return null;
        }

        return Team::query()->active()->where('id', $value)->first(['id'])?->id;
    }
}
