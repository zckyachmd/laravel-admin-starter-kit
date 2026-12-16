<?php

namespace App\Platform\Activity;

use App\Platform\Auth\Access\PermissionCatalog;

enum VisitModule: string
{
    case Dashboard = 'dashboard';
    case Users = 'users';
    case Account = 'account';
    case Settings = 'settings';
    case Diagnostics = 'diagnostics';
    case Help = 'help';

    public function allowsTeamScope(): bool
    {
        return in_array($this, [self::Dashboard, self::Users], true);
    }

    public function permission(): ?string
    {
        return match ($this) {
            self::Dashboard, self::Help => null,
            self::Users => PermissionCatalog::READ_USERS,
            self::Account => PermissionCatalog::MANAGE_OWN_ACCOUNT,
            self::Settings => PermissionCatalog::READ_ACCESS_CATALOG,
            self::Diagnostics => PermissionCatalog::READ_DIAGNOSTICS,
        };
    }
}
