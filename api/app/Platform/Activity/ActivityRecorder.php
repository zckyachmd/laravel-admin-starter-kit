<?php

namespace App\Platform\Activity;

use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use Illuminate\Support\Facades\Cache;
use LogicException;
use Spatie\Activitylog\Models\Activity;

final class ActivityRecorder
{
    public const string ACTIVITY = 'portal_activity';

    public const string DIRECTORY_EXPORTED = 'user_directory_exported';

    public const string ACCOUNT_PROFILE_UPDATED = 'account_profile_updated';

    public const string DISPLAY_NAME_CHANGED = 'display_name_changed';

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
    public function moduleVisited(User $actor, string $module, string $requestId, ?int $teamId = null): void
    {
        if (! Cache::add('portal-activity:visit:'.($teamId ?? 'instance').':'.$actor->getKey().':'.$module, true, 300)) {
            return;
        }

        activity(self::ACTIVITY)
            ->causedBy($actor)
            ->withProperties(['module' => $module, 'request_id' => $requestId])
            ->tap(static fn (Activity $record) => $record->setAttribute('team_id', $teamId))
            ->event(self::MODULE_VISITED)
            ->log('Portal module visited');
    }

    public function profileUpdated(User $actor, bool $nameChanged, string $requestId): void
    {
        $entry = activity(self::ACTIVITY)
            ->causedBy($actor)
            ->withProperty('request_id', $requestId)
            ->event($nameChanged ? self::DISPLAY_NAME_CHANGED : self::ACCOUNT_PROFILE_UPDATED)
            ->log($nameChanged ? 'Display name changed' : 'Account profile updated');

        if (! $entry instanceof Activity || ! $entry->exists) {
            throw new LogicException('Profile activity record was not written.');
        }
    }

    public function directoryExported(User $actor, string $requestId, ?int $teamId = null): void
    {
        activity(self::ACTIVITY)
            ->causedBy($actor)
            ->withProperty('request_id', $requestId)
            ->tap(static fn (Activity $record) => $record->setAttribute('team_id', $teamId))
            ->event(self::DIRECTORY_EXPORTED)
            ->log('User directory export prepared');
    }
}
