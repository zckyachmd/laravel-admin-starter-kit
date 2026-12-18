<?php

namespace App\Actions\Settings;

use App\Models\User;
use App\Platform\Activity\SettingsAudit;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Settings\InstanceSettings;
use Illuminate\Support\Facades\DB;
use SensitiveParameter;

final readonly class ManageInstanceSettings
{
    public function __construct(
        private PortalPermissions $permissions,
        private SensitiveActionProof $proof,
        private SyncSettingsCatalog $sync,
        private SettingsAudit $audit,
    ) {}

    public function canRead(User $actor): bool
    {
        return ! $actor->requires_setup
            && $this->permissions->allows($actor, PermissionCatalog::READ_ACCESS_CATALOG);
    }

    private function authorize(User $actor): void
    {
        abort_unless($this->canRead($actor), 403);
    }

    /** @return array<string, bool> */
    private function availability(): array
    {
        return InstanceSettings::availability($this->permissions->roleDefinitionScope() !== null);
    }

    /**
     * @return array{settings: array<string, array{enabled: bool, available: bool}>, requires_totp: bool}
     */
    public function read(User $actor): array
    {
        $this->authorize($actor);
        $settings = [];
        $available = $this->availability();
        $values = InstanceSettings::values();
        foreach ($values as $key => $enabled) {
            $settings[$key] = [
                'enabled' => $available[$key] && $enabled,
                'available' => $available[$key],
            ];
        }

        return ['settings' => $settings, 'requires_totp' => $this->proof->requiresAuthenticator($actor)];
    }

    /** @param array<string, bool> $changes */
    public function write(
        string $actorId,
        string $requestId,
        array $changes,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
    ): void {
        DB::transaction(function () use ($actorId, $requestId, $changes, $password, $code): void {
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_if($actor === null, 403);
            $this->authorize($actor);
            $available = $this->availability();
            foreach (array_keys($changes) as $key) {
                abort_unless($available[$key] ?? false, 403);
            }

            $this->proof->verify($actor, $password, $code);

            // Serialize edits to the stored keys and take the audited prior values from those reads.
            ($this->sync)();
            $before = InstanceSettings::lockValues(array_keys($changes));

            foreach ($changes as $key => $enabled) {
                if ($before[$key] === $enabled) {
                    continue;
                }
                InstanceSettings::set($key, $enabled);
                $this->audit->instanceSettingChanged($actor, $key, $before[$key], $enabled, $requestId);
            }
        });
    }
}
