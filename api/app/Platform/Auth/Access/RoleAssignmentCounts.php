<?php

namespace App\Platform\Auth\Access;

use App\Models\User;
use App\Support\PublicIds;
use Illuminate\Support\Facades\DB;

final class RoleAssignmentCounts
{
    /** @param list<int> $roleIds
     * @param  array<string, string|null>  $scope
     * @return array<int, int>
     */
    public static function scoped(array $roleIds, array $scope): array
    {
        if ($roleIds === []) {
            return [];
        }

        $connection = DB::connection();
        $columns = config('permission.column_names');
        $roleKey = $columns['role_pivot_key'] ?? 'role_id';
        $modelKey = $columns['model_morph_key'];
        $grammar = $connection->getQueryGrammar();
        $query = $connection->table(config('permission.table_names.model_has_roles'))
            ->whereIn($roleKey, $roleIds)
            ->where('model_type', (new User)->getMorphClass())
            ->where($scope);

        $teamId = $scope[$columns['team_foreign_key']] ?? null;
        $source = $teamId === null ? 'users' : 'team_memberships';
        $userKey = $teamId === null ? 'id' : 'user_id';
        $userId = PublicIds::asText($connection, $source.'.'.$userKey)->getValue($grammar);
        $morphId = $grammar->wrap(config('permission.table_names.model_has_roles').'.'.$modelKey);
        $query->whereExists(fn ($users) => $users->from($source)->whereRaw("{$userId} = {$morphId}")
            ->when($teamId !== null, fn ($memberships) => $memberships->where('team_memberships.team_id', $teamId)));

        return $query->select($roleKey)->selectRaw('COUNT(DISTINCT '.$grammar->wrap($modelKey).') AS assignment_count')
            ->groupBy($roleKey)->pluck('assignment_count', $roleKey)->map(fn ($count): int => (int) $count)->all();
    }

    /** @param list<int> $roleIds
     * @return array<int, int>
     */
    public static function platform(array $roleIds): array
    {
        if ($roleIds === []) {
            return [];
        }

        return DB::table(PlatformRoles::ASSIGNMENTS)->whereIn('role_id', $roleIds)
            ->select('role_id')->selectRaw('COUNT(*) AS assignment_count')->groupBy('role_id')
            ->pluck('assignment_count', 'role_id')->map(fn ($count): int => (int) $count)->all();
    }
}
