<?php

namespace Tests\Unit\Platform;

use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Settings\InstanceSettings;
use Tests\TestCase;

final class CatalogDefinitionTest extends TestCase
{
    public function test_default_access_catalog_keeps_existing_permission_keys_and_only_the_reserved_admin(): void
    {
        $keys = [
            'portal.access', 'account.manage-own', 'users.read', 'users.export',
            'users.change-member-status', 'users.end-sessions', 'users.resend-verification', 'users.recover-sign-in', 'users.invite-member', 'access.read', 'activity.read', 'diagnostics.read', 'audit.read',
        ];

        $this->assertSame($keys, PermissionCatalog::builtInPermissions());

        $this->assertSame([
            'permissions' => $keys,
            'roles' => ['admin' => $keys],
        ], PermissionCatalog::configured());
    }

    public function test_settings_groups_and_translation_keys_keep_the_existing_api_names(): void
    {
        $catalog = InstanceSettings::catalog();
        $this->assertSame(['modules', 'onboarding', 'access'], array_keys($catalog));
        foreach ($catalog as $group => $definitions) {
            foreach (array_keys($definitions) as $key) {
                foreach (['en', 'id'] as $locale) {
                    foreach (['name', 'description'] as $field) {
                        $this->assertTrue(app('translator')->hasForLocale("instance-settings.{$group}.{$key}.{$field}", $locale));
                    }
                }
            }
        }

        $this->assertSame([
            'team_invitations' => true,
            'team_direct_add' => false,
            'role_definitions' => true,
            'role_assignments' => true,
        ], InstanceSettings::defaults());
    }
}
