<?php

namespace App\Actions\Settings;

use App\Http\Middleware\RequireInvitationContext;
use App\Models\User;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Auth\SensitiveActionProof;
use App\Platform\Settings\PortalSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Lang;
use SensitiveParameter;

final readonly class ManagePortalSettings
{
    public function __construct(
        private PortalPermissions $permissions,
        private SensitiveActionProof $proof,
        private SyncSettingsCatalog $sync,
    ) {}

    private function authorize(User $actor): void
    {
        abort_unless(! $actor->requires_setup
            && $this->permissions->allows($actor, PermissionCatalog::READ_ACCESS_CATALOG), 403);
    }

    /** @return array{member_invitations: bool, role_definitions: bool, role_assignments: bool} */
    private function availability(Request $request): array
    {
        $reconciled = $this->permissions->roleDefinitionScope() !== null;

        return [
            'member_invitations' => RequireInvitationContext::availableFor($request),
            'role_definitions' => $reconciled && config('auth.access.role_definitions_allowed') === true,
            'role_assignments' => $reconciled && config('auth.access.role_assignments_allowed') === true,
        ];
    }

    /**
     * @return array{settings: array<string, array{enabled: bool, available: bool, labels: array{en: array{name: string, description: string}, id: array{name: string, description: string}}}>, requires_totp: bool}
     */
    public function read(User $actor, Request $request): array
    {
        $this->authorize($actor);
        $settings = [];
        $available = $this->availability($request);
        $values = PortalSettings::values();
        foreach (PortalSettings::catalog() as $group => $definitions) {
            foreach (array_keys($definitions) as $key) {
                $translation = "portal-settings.{$group}.{$key}";
                $label = static fn (string $locale): array => [
                    'name' => Lang::string($translation.'.name', [], $locale, fallback: false),
                    'description' => Lang::string($translation.'.description', [], $locale, fallback: false),
                ];
                $settings[$key] = [
                    'enabled' => $available[$key] && $values[$key],
                    'available' => $available[$key],
                    'labels' => ['en' => $label('en'), 'id' => $label('id')],
                ];
            }
        }

        return ['settings' => $settings, 'requires_totp' => $this->proof->requiresAuthenticator($actor)];
    }

    /** @param array<string, bool> $changes */
    public function write(
        int $actorId,
        Request $request,
        array $changes,
        #[SensitiveParameter] string $password,
        #[SensitiveParameter] ?string $code,
    ): void {
        DB::transaction(function () use ($actorId, $request, $changes, $password, $code): void {
            $actor = User::query()->lockForUpdate()->find($actorId);
            abort_if($actor === null, 403);
            $this->authorize($actor);
            $available = $this->availability($request);
            foreach (array_keys($changes) as $key) {
                abort_unless($available[$key] ?? false, 403);
            }

            $this->proof->verify($actor, $password, $code);

            // Serialize edits to the stored keys and take the audited prior values from those reads.
            ($this->sync)();
            $before = PortalSettings::lockValues(array_keys($changes));

            foreach ($changes as $key => $enabled) {
                if ($before[$key] === $enabled) {
                    continue;
                }
                PortalSettings::set($key, $enabled);
                DB::table('portal_settings_audits')->insert([
                    'actor_id' => $actorId,
                    'setting' => $key,
                    'previous' => $before[$key],
                    'current' => $enabled,
                    'created_at' => now('UTC'),
                ]);
            }
        });
    }
}
