<?php

namespace App\Http\Controllers\Api\V1\Activity;

use App\Http\Requests\V1\Activity\ListActivityRequest;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Activity\HistoryTeam;
use App\Platform\Activity\VisitModule;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Support\PublicIds;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;
use stdClass;

final class ListActivity
{
    private const LIMIT = 50;

    private const SCAN_LIMIT = 250;

    public function __invoke(ListActivityRequest $request, TeamPermissions $permissions): JsonResponse
    {
        $connection = (new User)->getConnection();
        $teamId = HistoryTeam::id($request);
        if ($teamId !== null) {
            $actor = $request->user();
            abort_unless($actor instanceof User && $permissions->allows($actor, $teamId, PermissionCatalog::READ_ACTIVITY), 403);
        }
        $kind = $request->validated('kind', 'all');
        $cursor = $this->cursor($request->validated('cursor'), $teamId, $kind);
        $events = $kind === 'visits' ? [] : [
            ActivityRecorder::DISPLAY_NAME_CHANGED, ActivityRecorder::ACCOUNT_PROFILE_UPDATED, ActivityRecorder::DIRECTORY_EXPORTED,
        ];
        if ($kind !== 'actions') {
            $events[] = ActivityRecorder::MODULE_VISITED;
        }

        $query = $connection->table('activity_log')->where('team_id', $teamId)
            ->where('log_name', ActivityRecorder::ACTIVITY)->whereIn('event', $events);
        $rows = $this->sourceRows($query, 'activity', 'properties', $cursor);
        if ($kind !== 'visits') {
            // Project status changes from authoritative audit history without duplicating writes.
            $query = $connection->table('audit_log')->where('team_id', $teamId)
                ->where('log_name', AuditLogWriter::LOG_NAME)->where('event', 'user_status_changed');
            $rows = [...$rows, ...$this->sourceRows($query, 'audit', 'attribute_changes', $cursor)];
        }
        usort($rows, static fn (array $a, array $b): int => [$b[1]->created_at, $b[0], $b[1]->id]
            <=> [$a[1]->created_at, $a[0], $a[1]->id]);

        $data = [];
        $processed = 0;
        $last = null;
        foreach ($rows as $row) {
            if ($processed === self::SCAN_LIMIT || count($data) === self::LIMIT) {
                break;
            }
            $processed++;
            $last = $row;
            $entry = $this->project($row[0], $row[1]);
            if ($entry !== null) {
                $data[] = $entry;
            }
        }

        $ids = array_values(array_unique(array_filter(array_column($data, 'actor_id'))));
        if ($ids !== []) {
            $mayReadActorNames = $teamId === null && Gate::allows(PermissionCatalog::READ_USERS);
            $query = User::query()->whereIn('id', $ids)->select('id');
            if ($mayReadActorNames) {
                $query->selectRaw('CASE WHEN NOT is_disabled THEN name END AS name');
            }
            $actors = $query->get()->keyBy('id');
            foreach ($data as &$entry) {
                $actor = $entry['actor_id'] === null ? null : $actors->get($entry['actor_id']);
                $entry['actor_id'] = $actor?->id;
                if ($mayReadActorNames && $actor !== null && is_string($name = $actor->getAttribute('name')) && trim($name) !== '') {
                    $entry['actor_name'] = $name;
                }
            }
            unset($entry);
        }

        $hasMore = $last !== null && $processed < count($rows);
        $payload = ['data' => $data, 'has_more' => $hasMore];
        if ($hasMore) {
            $payload['next_cursor'] = Crypt::encryptString(json_encode([
                'v' => 1, 'team' => $teamId, 'kind' => $kind,
                'source' => $last[0], 'time' => $last[1]->created_at, 'id' => (int) $last[1]->id,
            ], JSON_THROW_ON_ERROR));
        }

        return response()->json($payload);
    }

    /** @param array{source:string,time:string,id:int}|null $cursor
     * @return list<array{string,stdClass}>
     */
    private function sourceRows(Builder $query, string $source, string $metadata, ?array $cursor): array
    {
        $query->where('causer_type', (new User)->getMorphClass())->whereNotNull('causer_id')->whereNotNull('created_at');
        if ($cursor !== null) {
            // Merge order is timestamp, source, then row ID; a tie from a lower source is always older.
            $query->where(static function (Builder $older) use ($cursor, $source): void {
                $older->where('created_at', '<', $cursor['time']);
                if ($source < $cursor['source']) {
                    $older->orWhere('created_at', $cursor['time']);
                } elseif ($source === $cursor['source']) {
                    $older->orWhere(static fn (Builder $tie) => $tie->where('created_at', $cursor['time'])->where('id', '<', $cursor['id']));
                }
            });
        }

        return $query->orderByDesc('created_at')->orderByDesc('id')->limit(self::SCAN_LIMIT + 1)
            ->get(['id', 'event', 'causer_id', 'created_at', $metadata.' as metadata'])
            ->map(static fn (stdClass $row): array => [$source, $row])->values()->all();
    }

    /** @return array{actor_id:?string,event:string,occurred_at:string,module?:string}|null */
    private function project(string $source, stdClass $row): ?array
    {
        $event = $row->event;
        $module = null;
        if ($source === 'audit' || $event === ActivityRecorder::MODULE_VISITED) {
            $metadata = json_decode((string) $row->metadata, true);
            if ($source === 'audit') {
                $status = $metadata['attributes']['is_disabled'] ?? null;
                if (! is_bool($status)) {
                    return null;
                }
                $event = $status ? 'user_deactivated' : 'user_activated';
            } else {
                $module = $metadata['module'] ?? null;
                if (! is_string($module) || VisitModule::tryFrom($module) === null) {
                    return null;
                }
            }
        }

        return [
            'actor_id' => is_string($row->causer_id) && PublicIds::valid($row->causer_id) ? $row->causer_id : null,
            'event' => $event,
            'occurred_at' => Carbon::parse((string) $row->created_at, 'UTC')->format('Y-m-d\TH:i:s\Z'),
            ...($module === null ? [] : ['module' => $module]),
        ];
    }

    /** @return array{source:string,time:string,id:int}|null */
    private function cursor(?string $value, ?string $teamId, string $kind): ?array
    {
        if ($value === null) {
            return null;
        }

        try {
            $decoded = json_decode(Crypt::decryptString($value), true);
            if (is_array($decoded) && ($decoded['v'] ?? null) === 1
                && array_key_exists('team', $decoded) && $decoded['team'] === $teamId
                && ($decoded['kind'] ?? null) === $kind
                && in_array($decoded['source'] ?? null, ['activity', 'audit'], true)
                && is_string($decoded['time'] ?? null) && preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\z/', $decoded['time']) === 1
                && is_int($decoded['id'] ?? null) && $decoded['id'] > 0) {
                return ['source' => $decoded['source'], 'time' => $decoded['time'], 'id' => $decoded['id']];
            }
        } catch (DecryptException) {
            // Reject corrupted or expired-key cursors without exposing contents.
        }

        throw ValidationException::withMessages(['cursor' => ['Invalid activity cursor.']]);
    }
}
