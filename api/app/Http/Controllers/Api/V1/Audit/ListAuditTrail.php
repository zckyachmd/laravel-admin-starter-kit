<?php

namespace App\Http\Controllers\Api\V1\Audit;

use App\Http\Resources\V1\Audit\AuditTrailEntry;
use App\Models\AuditLog;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Activity\HistoryTeam;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Validation\ValidationException;

final class ListAuditTrail
{
    private const int LIMIT = 50;

    private const int SCAN_LIMIT = 250;

    public function __invoke(AuditTrailEntry $projection, Request $request, TeamPermissions $permissions): JsonResponse
    {
        $userClass = (new User)->getMorphClass();
        $teamId = HistoryTeam::id($request);
        $actor = $request->user();
        if ($teamId !== null) {
            abort_unless($actor instanceof User && $permissions->allows($actor, $teamId, PermissionCatalog::READ_AUDIT_TRAIL), 403);
        }
        $mayReadUserStatusReason = $teamId === null && $actor instanceof User
            && $actor->can(PermissionCatalog::READ_AUDIT_TRAIL) && $actor->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $mayReadUserRecoveryReason = $teamId === null && $actor instanceof User
            && $actor->can(PermissionCatalog::READ_AUDIT_TRAIL) && $actor->can(PermissionCatalog::RECOVER_USER_SIGN_IN);
        $mayReadSessionEndReason = $teamId === null && $actor instanceof User
            && $actor->can(PermissionCatalog::READ_AUDIT_TRAIL) && $actor->can(PermissionCatalog::END_USER_SESSIONS);
        $query = AuditLog::query()->where('team_id', $teamId)
            ->where('log_name', AuditLogWriter::LOG_NAME)
            ->whereIn('event', AuditTrailEntry::EVENTS)
            ->whereNotNull('created_at')
            ->orderByDesc('created_at')->orderByDesc('id')
            ->select(['id', 'team_id', 'event', 'causer_type', 'causer_id', 'subject_type', 'subject_id', 'attribute_changes', 'properties', 'created_at']);
        $cursor = $this->cursor($request, $teamId);
        if ($cursor !== null) {
            [$time, $id] = $cursor;
            $query->where(static function ($rows) use ($time, $id): void {
                $rows->where('created_at', '<', $time)
                    ->orWhere(static fn ($tie) => $tie->where('created_at', $time)->where('id', '<', $id));
            });
        }
        $entries = $query->limit(self::SCAN_LIMIT + 1)->get();
        $data = [];
        $last = null;
        $processed = 0;
        foreach ($entries as $entry) {
            if ($processed === self::SCAN_LIMIT || count($data) === self::LIMIT) {
                break;
            }
            $processed++;
            $last = $entry;
            $row = $projection->project($entry, $userClass, $mayReadUserStatusReason, $mayReadUserRecoveryReason, $mayReadSessionEndReason);
            if ($row === null) {
                continue;
            }
            $data[] = $row;
        }

        // A deleted account does not become linkable through a retained audit record.
        $ids = collect($data)->pluck('actor_id')->merge(collect($data)->pluck('subject_user_id'))->filter()->unique()->values();
        if ($ids->isNotEmpty()) {
            $visibleIds = array_fill_keys(User::query()->whereIn('id', $ids)->pluck('id')->all(), true);
            foreach ($data as &$row) {
                foreach (['actor_id', 'subject_user_id'] as $field) {
                    if (isset($row[$field]) && ! isset($visibleIds[$row[$field]])) {
                        $row[$field] = null;
                    }
                }
            }
            unset($row);
        }

        $hasMore = $last !== null && $processed < $entries->count();
        $payload = ['data' => $data, 'has_more' => $hasMore];
        if ($hasMore) {
            $payload['next_cursor'] = Crypt::encryptString(json_encode([
                'v' => 1, 'team' => $teamId, 'time' => $last->getRawOriginal('created_at'), 'id' => $last->id,
            ], JSON_THROW_ON_ERROR));
        }

        return response()->json($payload);
    }

    /** @return array{string, int}|null */
    private function cursor(Request $request, ?string $teamId): ?array
    {
        $value = $request->query('cursor');
        if ($value === null && ! $request->query->has('cursor')) {
            return null;
        }
        try {
            if (is_string($value) && strlen($value) <= 1024) {
                $decoded = json_decode(Crypt::decryptString($value), true);
                if (is_array($decoded) && ($decoded['v'] ?? null) === 1
                    && array_key_exists('team', $decoded) && $decoded['team'] === $teamId
                    && is_string($decoded['time'] ?? null)
                    && preg_match('/\A[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\z/', $decoded['time']) === 1
                    && is_int($decoded['id'] ?? null) && $decoded['id'] > 0) {
                    return [$decoded['time'], $decoded['id']];
                }
            }
        } catch (DecryptException) {
            // Reject modified or expired-key cursors without exposing their contents.
        }

        throw ValidationException::withMessages(['cursor' => ['Invalid audit cursor.']]);
    }
}
