<?php

namespace App\Platform\Auth\Access;

use DomainException;

class PermissionCatalog
{
    /** @return array{permissions: list<string>, roles: array<string, list<string>>} */
    public static function configured(): array
    {
        return self::validate(app(self::class)->definitions());
    }

    /**
     * @param  array<array-key, mixed>  $definition
     * @return array{permissions: list<string>, roles: array<string, list<string>>}
     */
    private static function validate(array $definition): array
    {
        $permissions = $definition['permissions'] ?? null;
        $roles = $definition['roles'] ?? null;

        if (! self::isNameList($permissions) || ! in_array('portal.access', $permissions, true)
            || ! is_array($roles) || ! isset($roles['admin']) || array_key_exists('member', $roles)) {
            throw new DomainException('The portal catalog requires named permissions and the reserved Admin template, with no Member role.');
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

    /** @return array{permissions: list<string>, roles: array<string, list<string>>} */
    protected function definitions(): array
    {
        $catalog = require __DIR__.'/access-catalog.php';
        $permissions = [];
        foreach ($catalog['permissions'] as $resource => $capabilities) {
            if (! self::isName($resource) || str_contains($resource, '.') || ! self::isNameList($capabilities)
                || $capabilities === []) {
                throw new DomainException('Each catalog resource must declare a non-empty list of distinct capabilities.');
            }

            foreach ($capabilities as $capability) {
                if (str_contains($capability, '.')) {
                    throw new DomainException('Declare unqualified capabilities inside their catalog resource.');
                }
                $permissions[] = $resource.'.'.$capability;
            }
        }

        $roles = [];
        foreach ($catalog['roles'] as $name => $grants) {
            if ($name === 'admin' && $grants === 'complete') {
                $grants = $permissions;
            }
            if (! self::isNameList($grants)) {
                throw new DomainException('Declare explicit permission keys for every non-Admin template.');
            }
            $roles[$name] = $grants;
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
