<?php

namespace App\Platform\Installation;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use JsonException;

final class InstallationState
{
    public const TABLE = 'settings';

    public const KEY = ['group' => '_installation', 'name' => 'access'];

    public static function query(): Builder
    {
        return DB::table(self::TABLE)->where(self::KEY);
    }

    public static function create(bool $teams): void
    {
        DB::table(self::TABLE)->insert(self::KEY + self::attributes($teams, null));
    }

    /** @return object{permission_teams:bool,permission_catalog_ready_at:?string}|null */
    public static function read(bool $lock = false): ?object
    {
        $row = self::query()->where('locked', true)->when($lock, fn (Builder $q) => $q->lockForUpdate())->first(['payload']);
        try {
            $value = $row === null ? null : json_decode($row->payload, false, flags: JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        if (! is_object($value) || ! isset($value->permission_teams) || ! is_bool($value->permission_teams)
            || ! property_exists($value, 'permission_catalog_ready_at')
            || ($value->permission_catalog_ready_at !== null && (! is_string($value->permission_catalog_ready_at) || $value->permission_catalog_ready_at === ''))) {
            return null;
        }

        return $value;
    }

    public static function markCatalogReady(string $ready): void
    {
        self::query()->where('locked', true)->update([
            'payload->permission_catalog_ready_at' => $ready,
            'updated_at' => now('UTC'),
        ]);
    }

    /** @return array{locked: true, payload: string, created_at: mixed, updated_at: mixed} */
    public static function attributes(bool $teams, ?string $ready): array
    {
        return [
            'locked' => true,
            'payload' => json_encode(['permission_teams' => $teams, 'permission_catalog_ready_at' => $ready], JSON_THROW_ON_ERROR),
            'created_at' => now('UTC'),
            'updated_at' => now('UTC'),
        ];
    }
}
