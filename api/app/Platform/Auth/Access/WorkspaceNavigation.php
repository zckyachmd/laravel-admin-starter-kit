<?php

namespace App\Platform\Auth\Access;

use App\Actions\Access\ManageRoleDefinitions;
use App\Actions\Settings\ManageInstanceSettings;
use App\Actions\Teams\ManageTeamAccess;
use App\Models\User;

final readonly class WorkspaceNavigation
{
    public function __construct(
        private TeamPermissions $teams,
        private ManageTeamAccess $teamRoles,
        private ManageRoleDefinitions $instanceRoles,
        private ManageInstanceSettings $settings,
    ) {}

    /** @return array<string, bool>|null */
    public function for(User $actor, ?int $teamId, bool $observer): ?array
    {
        if ($actor->requires_setup || $actor->is_disabled) {
            return null;
        }
        $instance = $actor->can('access-admin');
        if ($teamId === null && ! $instance) {
            return null;
        }

        $visible = fn (string $permission): bool => $teamId === null
            ? $actor->can($permission)
            : ! $observer && $this->teams->allows($actor, $teamId, $permission);

        return [
            'users' => ($teamId !== null && $observer) || $visible(PermissionCatalog::READ_USERS),
            'roles' => $teamId === null ? $this->instanceRoles->canReadCatalog($actor)
                : ! $observer && $this->teamRoles->canReadRoles($teamId, $actor),
            'activity' => $visible(PermissionCatalog::READ_ACTIVITY),
            'audit_trail' => $visible(PermissionCatalog::READ_AUDIT_TRAIL),
            'settings' => $instance && $this->settings->canRead($actor),
            'diagnostics' => $instance && $actor->can(PermissionCatalog::READ_DIAGNOSTICS),
        ];
    }
}
