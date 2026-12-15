<?php

namespace Tests\Unit\Platform;

use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalCapability;
use App\Platform\Settings\PortalSettings;
use Tests\TestCase;

final class CatalogDefinitionTest extends TestCase
{
    public function test_default_access_catalog_keeps_existing_permission_keys_and_only_the_reserved_admin(): void
    {
        $keys = [
            'portal.access', 'account.manage-own', 'users.read', 'users.export', 'users.import',
            'users.change-member-status', 'users.invite-member', 'access.read', 'activity.read', 'diagnostics.read',
        ];

        $this->assertSame($keys, array_map(static fn (PortalCapability $capability): string => $capability->value, PortalCapability::cases()));

        $this->assertSame([
            'permissions' => $keys,
            'roles' => ['admin' => $keys],
        ], PermissionCatalog::configured());
    }

    public function test_settings_groups_do_not_become_part_of_persisted_setting_keys(): void
    {
        $this->assertSame([
            'member_invitations' => true,
            'role_definitions' => true,
            'role_assignments' => true,
        ], PortalSettings::defaults());
    }
}
