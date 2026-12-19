<?php

namespace App\Platform\Auth\Access;

use DomainException;

class PermissionCatalog
{
    public const string CREATE_TEAMS = 'teams.create';

    public const string OBSERVE_TEAMS = 'teams.observe';

    public const string ACCESS = 'portal.access';

    public const string MANAGE_OWN_ACCOUNT = 'account.manage-own';

    public const string READ_USERS = 'users.read';

    public const string EXPORT_USERS = 'users.export';

    public const string CHANGE_MEMBER_STATUS = 'users.change-member-status';

    public const string END_USER_SESSIONS = 'users.end-sessions';

    public const string RESEND_USER_VERIFICATION = 'users.resend-verification';

    public const string RECOVER_USER_SIGN_IN = 'users.recover-sign-in';

    public const string INVITE_MEMBER = 'users.invite-member';

    public const string READ_ACCESS_CATALOG = 'access.read';

    public const string READ_ACTIVITY = 'activity.read';

    public const string READ_AUDIT_TRAIL = 'audit.read';

    public const string READ_DIAGNOSTICS = 'diagnostics.read';

    /** @return list<string> */
    public static function builtInPermissions(): array
    {
        return [
            self::ACCESS,
            self::MANAGE_OWN_ACCOUNT,
            self::READ_USERS,
            self::EXPORT_USERS,
            self::CHANGE_MEMBER_STATUS,
            self::END_USER_SESSIONS,
            self::RESEND_USER_VERIFICATION,
            self::RECOVER_USER_SIGN_IN,
            self::INVITE_MEMBER,
            self::READ_ACCESS_CATALOG,
            self::READ_ACTIVITY,
            self::READ_DIAGNOSTICS,
            self::READ_AUDIT_TRAIL,
        ];
    }

    /**
     * @param  list<string>  $permissions
     * @return list<string>
     */
    public static function teamScoped(array $permissions): array
    {
        return array_values(array_diff($permissions, [
            self::END_USER_SESSIONS,
            self::RESEND_USER_VERIFICATION,
            self::RECOVER_USER_SIGN_IN,
        ]));
    }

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

        if (! self::isNameList($permissions) || ! in_array(self::ACCESS, $permissions, true)
            || array_intersect([self::OBSERVE_TEAMS, self::CREATE_TEAMS], $permissions) !== []
            || ! is_array($roles) || ! isset($roles['admin'])
            || array_intersect(['member', PlatformRoles::SUPER_ADMIN, PlatformRoles::APP_ADMIN], array_keys($roles)) !== []) {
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
        $permissions = self::builtInPermissions();

        return ['permissions' => $permissions, 'roles' => ['admin' => $permissions]];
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
