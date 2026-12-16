<?php

namespace App\Platform\Settings;

use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Spatie\LaravelSettings\SettingsRepositories\SettingsRepository;
use UnexpectedValueException;

final class InstanceSettings
{
    /** @return array<string, array<string, bool>> */
    public static function catalog(): array
    {
        return require __DIR__.'/settings-catalog.php';
    }

    /** @return array{team_invitations: bool, member_invitations: bool, team_direct_add: bool, role_definitions: bool, role_assignments: bool} */
    public static function defaults(): array
    {
        $defaults = [];
        foreach (self::catalog() as $definitions) {
            foreach ($definitions as $key => $default) {
                if (array_key_exists($key, $defaults)) {
                    throw new UnexpectedValueException('A portal setting key may only occur once.');
                }

                $defaults[$key] = $default;
            }
        }

        /** @var array{team_invitations: bool, member_invitations: bool, team_direct_add: bool, role_definitions: bool, role_assignments: bool} $defaults */
        return $defaults;
    }

    /** @return array{team_invitations: bool, member_invitations: bool, team_direct_add: bool, role_definitions: bool, role_assignments: bool} */
    public static function values(): array
    {
        $values = self::defaults();
        $repository = app(SettingsRepository::class);
        foreach (self::catalog() as $group => $definitions) {
            $stored = array_intersect_key($repository->getPropertiesInGroup($group), $definitions);
            foreach ($stored as $key => $value) {
                $values[$key] = self::boolean($value);
            }
        }

        return $values;
    }

    /** @param list<string> $keys
     * @return array<string, bool>
     */
    public static function lockValues(array $keys): array
    {
        $values = [];
        // Read the exact payload at lock acquisition, not from a previous MySQL snapshot.
        foreach (self::catalog() as $group => $definitions) {
            $names = array_intersect(array_keys($definitions), $keys);
            $rows = DB::table('settings')->where('group', $group)->whereIn('name', $names)
                ->orderBy('name')->lockForUpdate()->pluck('payload', 'name');
            foreach ($rows as $key => $payload) {
                $values[$key] = self::boolean(json_decode($payload, flags: JSON_THROW_ON_ERROR));
            }
        }

        return $values;
    }

    public static function set(string $key, bool $enabled): void
    {
        foreach (self::catalog() as $group => $definitions) {
            if (array_key_exists($key, $definitions)) {
                app(SettingsRepository::class)->updatePropertiesPayload($group, [$key => $enabled]);

                return;
            }
        }

        throw new InvalidArgumentException('Unknown portal setting.');
    }

    private static function boolean(mixed $value): bool
    {
        return is_bool($value) ? $value
            : throw new UnexpectedValueException('A portal setting does not contain a valid boolean.');
    }
}
