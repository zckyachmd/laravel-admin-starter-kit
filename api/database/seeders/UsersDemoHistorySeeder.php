<?php

namespace Database\Seeders;

use App\Models\User;
use App\Platform\Auth\Access\PortalPermissions;
use App\Platform\Development\LocalUsersDemo;
use App\Platform\Installation\InstallationState;
use Database\Factories\AuditLogFactory;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class UsersDemoHistorySeeder extends Seeder
{
    public function run(): void
    {
        LocalUsersDemo::assertCanSeed();
        $count = DB::transaction(function (): int {
            if (InstallationState::read(lock: true)?->permission_catalog_ready_at === null) {
                throw new RuntimeException('Run UsersDemoSeeder before adding demo history.');
            }

            $identities = UsersDemoSeeder::identities();
            $fixtures = User::query()->whereIn('email', array_keys($identities))->orderBy('id')->lockForUpdate()->get();
            if ($fixtures->count() !== count($identities)) {
                throw new RuntimeException('Run UsersDemoSeeder before adding demo history. Nothing changed.');
            }
            foreach ($fixtures as $user) {
                if ($user->name !== $identities[$user->email] || $user->is_admin || $user->requires_setup
                    || app(PortalPermissions::class)->hasPlatformRole($user)) {
                    throw new RuntimeException('Reserved Users demo identities do not match. Nothing changed.');
                }
            }

            $count = 0;
            foreach ($fixtures as $user) {
                $history = DB::table('audit_log')->whereNull('team_id')
                    ->where('subject_id', $user->id)->where('subject_type', $user->getMorphClass())
                    ->whereIn('event', ['user_status_changed', LocalUsersDemo::HISTORY_EVENT]);
                // Preserve all prior status history (whether authored or synthetic).
                if ($user->status_revision !== 0 || $history->exists()) {
                    continue;
                }

                if (! $user->is_disabled) {
                    AuditLogFactory::new()->demoStatus($user, true)->create();
                    $count++;
                }
                AuditLogFactory::new()->demoStatus($user, $user->is_disabled)->create();
                $count++;
            }

            return $count;
        });

        $this->command?->info("Created {$count} labeled demo status events; no accounts were changed.");
    }
}
