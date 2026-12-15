<?php

namespace App\Auth\Access;

use DomainException;

final class PermissionCatalog
{
    /** @return array{permissions: list<string>, roles: array<string, list<string>>} */
    public static function configured(): array
    {
        $provider = config('portal-permissions.source');
        if (! is_string($provider) || ! is_subclass_of($provider, PermissionCatalogSource::class)) {
            throw new DomainException('The configured portal catalog source must implement PermissionCatalogSource.');
        }

        $definition = app($provider)->definitions();
        $permissions = $definition['permissions'] ?? null;
        $roles = $definition['roles'] ?? null;

        if (! self::isNameList($permissions) || ! in_array('portal.access', $permissions, true)
            || ! is_array($roles) || ! isset($roles['admin'], $roles['member'])
            || $roles['member'] !== []) {
            throw new DomainException('The portal catalog requires named permissions and the reserved Admin and empty Member templates.');
        }

        foreach ($roles as $name => $grants) {
            if (! self::isName($name) || ! self::isNameList($grants) || array_diff($grants, $permissions) !== []) {
                throw new DomainException('The portal catalog contains an invalid role or an unknown permission.');
            }
        }

        if (array_diff($permissions, $roles['admin']) !== []) {
            throw new DomainException('The reserved Admin template must hold the complete portal permission catalog.');
        }

        return ['permissions' => $permissions, 'roles' => $roles];
    }

    /** @phpstan-assert-if-true list<string> $values */
    private static function isNameList(mixed $values): bool
    {
        if (! is_array($values) || ! array_is_list($values)) {
            return false;
        }

        foreach ($values as $value) {
            if (! self::isName($value)) {
                return false;
            }
        }

        return count(array_unique($values)) === count($values);
    }

    private static function isName(mixed $value): bool
    {
        return is_string($value) && strlen($value) <= 96
            && preg_match('/\A[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*\z/D', $value) === 1;
    }
}
