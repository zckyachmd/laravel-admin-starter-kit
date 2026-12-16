<?php

namespace App\Http\Controllers\Api\V1\Portal;

use App\Models\User;
use App\Platform\Activity\PortalHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

final class ListPortalActivity
{
    private const LIMIT = 50;

    public function __invoke(): JsonResponse
    {
        $connection = (new User)->getConnection();
        $entries = [];

        // Bound each indexed source before combining; do not copy the existing status audit.
        $status = $connection->table('user_status_audits')->orderByDesc('created_at')->orderByDesc('id')
            ->limit(self::LIMIT + 1)->get(['id', 'actor_id', 'new_is_disabled', 'created_at']);
        $profile = $connection->table('account_profile_audits')->orderByDesc('created_at')->orderByDesc('id')
            ->limit(self::LIMIT + 1)->get(['id', 'actor_id', 'created_at']);

        foreach ($status as $entry) {
            $entries[] = $this->entry('status', (int) $entry->id, (int) $entry->actor_id,
                $entry->new_is_disabled ? 'user_deactivated' : 'user_activated', (string) $entry->created_at);
        }

        foreach ($profile as $entry) {
            $entries[] = $this->entry('profile', (int) $entry->id, (int) $entry->actor_id,
                'display_name_changed', (string) $entry->created_at);
        }

        $exports = $connection->table('activity_log')
            ->where('log_name', PortalHistory::ACTIVITY)->where('event', PortalHistory::DIRECTORY_EXPORTED)
            ->where('causer_type', (new User)->getMorphClass())->whereNotNull('causer_id')
            ->orderByDesc('id')->limit(self::LIMIT + 1)->get(['id', 'causer_id', 'created_at']);

        foreach ($exports as $entry) {
            $entries[] = $this->entry('export', (int) $entry->id, (int) $entry->causer_id,
                PortalHistory::DIRECTORY_EXPORTED, (string) $entry->created_at);
        }

        $visits = $connection->table('activity_log')
            ->where('log_name', PortalHistory::ACTIVITY)->where('event', PortalHistory::MODULE_VISITED)
            ->where('causer_type', (new User)->getMorphClass())->whereNotNull('causer_id')
            ->orderByDesc('id')->limit(self::LIMIT + 1)->get(['id', 'causer_id', 'properties', 'created_at']);

        foreach ($visits as $visit) {
            $properties = json_decode((string) $visit->properties, true);
            $module = is_array($properties) ? ($properties['module'] ?? null) : null;
            if (is_string($module) && array_key_exists($module, PortalHistory::VISIT_CAPABILITIES)) {
                $entries[] = $this->entry('visit', (int) $visit->id, (int) $visit->causer_id,
                    PortalHistory::MODULE_VISITED, (string) $visit->created_at) + ['module' => $module];
            }
        }

        usort($entries, static fn (array $a, array $b): int => [$b['occurred_at'], $b['_source'], $b['_id']]
            <=> [$a['occurred_at'], $a['_source'], $a['_id']]);

        $data = array_map(static fn (array $entry): array => [
            'actor_id' => $entry['actor_id'],
            'event' => $entry['event'],
            'occurred_at' => $entry['occurred_at'],
            ...(isset($entry['module']) ? ['module' => $entry['module']] : []),
        ], array_slice($entries, 0, self::LIMIT));

        return response()->json(['data' => $data, 'has_more' => count($entries) > self::LIMIT]);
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
