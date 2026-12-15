<?php

namespace App\Platform\Settings;

use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use UnexpectedValueException;

final class SettingsCatalog
{
    /** @return array{member_invitations: bool, role_definitions: bool, role_assignments: bool} */
    private static function defaults(): array
    {
        /** @var array{member_invitations: bool, role_definitions: bool, role_assignments: bool} $defaults */
        $defaults = require __DIR__.'/settings-catalog.php';

        return $defaults;
    }

    /** @return array{member_invitations:bool,role_definitions:bool,role_assignments:bool} */
    public static function values(): array
    {
        $settings = self::defaults();
        $stored = DB::table('portal_settings')->whereIn('key', array_keys($settings))->pluck('value', 'key');

        foreach ($stored as $key => $value) {
            $settings[$key] = match ($value) {
                true, 1, '1' => true,
                false, 0, '0' => false,
                default => throw new UnexpectedValueException('A portal setting does not contain a valid boolean.'),
            };
        }

        return $settings;
    }

    public static function sync(): int
    {
        return DB::transaction(function (): int {
            $defaults = self::defaults();
            $added = 0;
            $stored = DB::table('portal_settings')->whereIn('key', array_keys($defaults))->pluck('key');

            foreach ($defaults as $key => $enabled) {
                if ($stored->containsStrict($key)) {
                    continue;
                }

                try {
                    DB::table('portal_settings')->insert(['key' => $key, 'value' => $enabled]);
                    $added++;
                } catch (UniqueConstraintViolationException) {
                    // A concurrent sync or writer added this key. Keep its value.
                }
            }

            return $added;
        }, attempts: 3);
    }

    public static function set(string $key, bool $enabled): void
    {
        if (! array_key_exists($key, self::defaults())) {
            throw new InvalidArgumentException('Unknown portal setting.');
        }

        DB::table('portal_settings')->upsert([['key' => $key, 'value' => $enabled]], ['key'], ['value']);
    }
}
