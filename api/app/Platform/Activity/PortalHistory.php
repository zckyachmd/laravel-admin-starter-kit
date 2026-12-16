<?php

namespace App\Platform\Activity;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Cache;
use LogicException;
use Spatie\Activitylog\Models\Activity;

final class PortalHistory
{
    public const string ACTIVITY = 'portal_activity';

    public const string AUDIT = 'portal_audit';

    public const string DIRECTORY_EXPORTED = 'user_directory_exported';

    public const string PUSH_PREFERENCE_CHANGED = 'web_push_preference_changed';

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

    public function webPushPreferenceChanged(User $actor, bool $before, bool $after, string $requestId): void
    {
        if ($before === $after) {
            return;
        }

        $record = activity(self::AUDIT)
            ->causedBy($actor)
            ->withProperty('request_id', $requestId)
            ->performedOn($actor)
            ->event(self::PUSH_PREFERENCE_CHANGED)
            ->withChanges([
                'old' => ['web_push_enabled' => $before],
                'attributes' => ['web_push_enabled' => $after],
            ])
            ->log('Web push preference changed');

        if (! $record instanceof Activity || ! $record->exists) {
            throw new LogicException('Web push preference audit record was not written.');
        }
    }
}
