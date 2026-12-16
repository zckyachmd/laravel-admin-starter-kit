<?php

namespace App\Http\Controllers\Api\V1\Activity;

use App\Http\Requests\V1\Activity\ListActivityRequest;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\HistoryTeam;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Database\Connection;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Gate;

/** @phpstan-type ActivityEntry array{_source: string, _id: int, actor_id: int, event: string, occurred_at: string, module?: string} */
final class ListActivity
{
    private const LIMIT = 50;

    public function __invoke(ListActivityRequest $request, TeamPermissions $permissions): JsonResponse
    {
        $connection = (new User)->getConnection();
        $teamId = HistoryTeam::id($request);
        if ($teamId !== null) {
            $actor = $request->user();
            abort_unless($actor instanceof User && $permissions->allows($actor, $teamId, PermissionCatalog::READ_ACTIVITY), 403);
        }
        $kind = $request->validated('kind', 'all');
        $entries = [
            ...($kind === 'visits' ? [] : $this->actions($connection, $teamId)),
            ...($kind === 'actions' ? [] : $this->visits($connection, $teamId)),
        ];

        usort($entries, static fn (array $a, array $b): int => [$b['occurred_at'], $b['_source'], $b['_id']]
            <=> [$a['occurred_at'], $a['_source'], $a['_id']]);

        $page = array_slice($entries, 0, self::LIMIT);
        $actorNames = $teamId === null ? $this->actorNames($page) : [];
        $data = array_map(static fn (array $entry): array => [
            'actor_id' => $entry['actor_id'],
            'event' => $entry['event'],
            'occurred_at' => $entry['occurred_at'],
            ...(isset($entry['module']) ? ['module' => $entry['module']] : []),
            ...(isset($actorNames[$entry['actor_id']]) ? ['actor_name' => $actorNames[$entry['actor_id']]] : []),
        ], $page);

        return response()->json(['data' => $data, 'has_more' => count($entries) > self::LIMIT]);
    }

    /**
     * @param  list<ActivityEntry>  $page
     * @return array<int, string>
     */
    private function actorNames(array $page): array
    {
        if ($page === [] || ! Gate::allows(PermissionCatalog::READ_USERS)) {
            return [];
        }

        $names = [];
        $ids = array_values(array_unique(array_column($page, 'actor_id')));
        foreach (User::query()->whereIntegerInRaw('id', $ids)->where('is_disabled', false)->get(['id', 'name']) as $actor) {
            if (trim($actor->name) !== '') {
                $names[$actor->id] = $actor->name;
            }
        }

        return $names;
    }

    /** @return list<ActivityEntry> */
    private function actions(Connection $connection, ?int $teamId): array
    {
        $entries = [];

        // Project status changes from authoritative audit history without writing duplicate activity rows.
        $status = $connection->table('audit_log')->where('team_id', $teamId)->where('log_name', 'portal_audit')->where('event', 'user_status_changed')
            ->where('causer_type', (new User)->getMorphClass())->whereNotNull('causer_id')
            ->orderByDesc('created_at')->orderByDesc('id')->limit(self::LIMIT + 1)->get(['id', 'causer_id', 'attribute_changes', 'created_at']);
        foreach ($status as $entry) {
            $changes = json_decode((string) $entry->attribute_changes, true);
            $after = $changes['attributes']['is_disabled'] ?? null;
            if (is_bool($after)) {
                $entries[] = $this->entry('status', (int) $entry->id, (int) $entry->causer_id,
                    $after ? 'user_deactivated' : 'user_activated', (string) $entry->created_at);
            }
        }

        foreach ([
            'profile' => ActivityRecorder::DISPLAY_NAME_CHANGED,
            'profile-update' => ActivityRecorder::ACCOUNT_PROFILE_UPDATED,
            'export' => ActivityRecorder::DIRECTORY_EXPORTED,
        ] as $source => $event) {
            $rows = $connection->table('activity_log')->where('team_id', $teamId)
                ->where('log_name', ActivityRecorder::ACTIVITY)->where('event', $event)
                ->where('causer_type', (new User)->getMorphClass())->whereNotNull('causer_id')
                ->orderByDesc('id')->limit(self::LIMIT + 1)->get(['id', 'causer_id', 'created_at']);

            foreach ($rows as $entry) {
                $entries[] = $this->entry($source, (int) $entry->id, (int) $entry->causer_id, $event, (string) $entry->created_at);
            }
        }

        return $entries;
    }

    /** @return list<ActivityEntry> */
    private function visits(Connection $connection, ?int $teamId): array
    {
        $entries = [];
        $visits = $connection->table('activity_log')->where('team_id', $teamId)
            ->where('log_name', ActivityRecorder::ACTIVITY)->where('event', ActivityRecorder::MODULE_VISITED)
            ->where('causer_type', (new User)->getMorphClass())->whereNotNull('causer_id')
            ->orderByDesc('id')->limit(self::LIMIT + 1)->get(['id', 'causer_id', 'properties', 'created_at']);

        foreach ($visits as $visit) {
            $properties = json_decode((string) $visit->properties, true);
            $module = is_array($properties) ? ($properties['module'] ?? null) : null;
            if (is_string($module) && array_key_exists($module, ActivityRecorder::VISIT_CAPABILITIES)) {
                $entries[] = $this->entry('visit', (int) $visit->id, (int) $visit->causer_id,
                    ActivityRecorder::MODULE_VISITED, (string) $visit->created_at) + ['module' => $module];
            }
        }

        return $entries;
    }

    /** @return array{_source: string, _id: int, actor_id: int, event: string, occurred_at: string} */
    private function entry(string $source, int $id, int $actor, string $event, string $time): array
    {
        return [
            '_source' => $source,
            '_id' => $id,
            'actor_id' => $actor,
            'event' => $event,
            'occurred_at' => Carbon::parse($time, 'UTC')->format('Y-m-d\TH:i:s\Z'),
        ];
    }
}
