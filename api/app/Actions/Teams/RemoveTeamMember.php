<?php

namespace App\Actions\Teams;

use App\Models\Team;
use App\Models\User;
use App\Platform\Installation\InstallationState;
use DomainException;
use Illuminate\Support\Facades\DB;

final readonly class RemoveTeamMember
{
    public function __construct(private TeamAdministratorGuard $guard) {}

    /**
     * Internal mutation. A future entry point must authorize the actor and audit the write.
     * All membership, role and lifecycle writers must lock the same team row first.
     */
    public function execute(string $teamId, string $userId): bool
    {
        if (config('permission.teams') !== true) {
            throw new DomainException('Team membership management is not enabled.');
        }

        return DB::transaction(function () use ($teamId, $userId): bool {
            $team = Team::query()->active()->whereKey($teamId)->lockForUpdate()->first();
            if ($team === null) {
                throw new DomainException('An active team is required.');
            }

            $state = InstallationState::read();
            $ready = $state?->permission_teams === true && $state->permission_catalog_ready_at !== null;
            if (! $ready) {
                throw new DomainException('Team membership storage is not ready.');
            }

            $membership = DB::table('team_memberships')->where('team_id', $teamId)
                ->where('user_id', $userId);
            if (! $membership->exists()) {
                return false;
            }

            $tables = config('permission.table_names');
            $columns = config('permission.column_names');
            $scope = [$columns['team_foreign_key'] => $teamId];
            $this->guard->requireReplacement($team, $userId);
            $morph = (new User)->getMorphClass();
            $modelKey = $columns['model_morph_key'];
            $subject = $scope + ['model_type' => $morph, $modelKey => $userId];
            DB::table($tables['model_has_permissions'])->where($subject)->delete();
            DB::table($tables['model_has_roles'])->where($subject)->delete();
            $membership->delete();

            return true;
        });
    }
}
