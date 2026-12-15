<?php

namespace App\Platform\Settings;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use UnexpectedValueException;

final class SettingsCatalog
{
    /** @return array{member_invitations: bool, role_definitions: bool, role_assignments: bool} */
    public static function defaults(): array
    {
        $groups = require __DIR__.'/settings-catalog.php';
        $defaults = [];
        foreach ($groups as $group) {
            foreach ($group as $key => $value) {
                if (array_key_exists($key, $defaults) || ! is_bool($value)) {
                    throw new UnexpectedValueException('Each catalog setting must have one boolean default.');
                }
                $defaults[$key] = $value;
            }
        }

        /** @var array{member_invitations: bool, role_definitions: bool, role_assignments: bool} $defaults */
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

    public static function set(string $key, bool $enabled): void
    {
        if (! array_key_exists($key, self::defaults())) {
            throw new InvalidArgumentException('Unknown portal setting.');
        }

        DB::table('portal_settings')->upsert([['key' => $key, 'value' => $enabled]], ['key'], ['value']);
    }
}
