<?php

namespace App\Platform\Activity;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Cache;

final class PortalHistory
{
    public const string ACTIVITY = 'portal_activity';

    public const string DIRECTORY_EXPORTED = 'user_directory_exported';

    public const string MODULE_VISITED = 'module_visited';

    public const array VISIT_CAPABILITIES = [
        'dashboard' => null,
        'users' => PermissionCatalog::READ_USERS,
        'account' => PermissionCatalog::MANAGE_OWN_ACCOUNT,
        'settings' => PermissionCatalog::READ_ACCESS_CATALOG,
        'diagnostics' => PermissionCatalog::READ_DIAGNOSTICS,
        'help' => null,
    ];

    /** @param key-of<self::VISIT_CAPABILITIES> $module */
    public function moduleVisited(User $actor, string $module, string $requestId): void
    {
        if (! Cache::add('portal-activity:visit:'.$actor->getKey().':'.$module, true, 300)) {
            return;
        }

        activity(self::ACTIVITY)
            ->causedBy($actor)
            ->withProperties(['module' => $module, 'request_id' => $requestId])
            ->event(self::MODULE_VISITED)
            ->log('Portal module visited');
    }

    public function directoryExported(User $actor, string $requestId): void
    {
        activity(self::ACTIVITY)
            ->causedBy($actor)
            ->withProperty('request_id', $requestId)
            ->event(self::DIRECTORY_EXPORTED)
            ->log('User directory export prepared');
    }
}
