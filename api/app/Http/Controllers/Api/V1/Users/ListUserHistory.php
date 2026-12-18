<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\AssistUserEmailVerification;
use App\Actions\Users\EndUserSessions;
use App\Actions\Users\UserDirectory;
use App\Enums\UserStatusReason;
use App\Http\Requests\V1\Users\ListUserHistoryRequest;
use App\Models\User;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Platform\Development\LocalUsersDemo;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Validation\ValidationException;

class ListUserHistory
{
    private const int PAGE_SIZE = 25;

    private const string TEAM_MEMBER_ADDED = 'team_member_added';

    public function __invoke(ListUserHistoryRequest $request, string $user, UserDirectory $directory, TeamPermissions $permissions): JsonResponse
    {
        $user = User::query()->where('id', $user)->firstOrFail();
        $actor = $request->user();
        $reviewSessionReason = $actor->can(PermissionCatalog::READ_AUDIT_TRAIL);
        $reviewStatusReason = $actor->can(PermissionCatalog::CHANGE_MEMBER_STATUS);
        $events = ['user_status_changed'];
        if ($actor->can(PermissionCatalog::END_USER_SESSIONS)) {
            $events[] = EndUserSessions::AUDIT_EVENT;
        }
        if ($actor->can(PermissionCatalog::RESEND_USER_VERIFICATION)) {
            $events[] = AssistUserEmailVerification::AUDIT_EVENT;
        }

        $teamNames = [];
        $directoryTeams = $reviewSessionReason ? array_column($directory->teams($actor), 'name', 'id') : [];
        if ($directoryTeams !== []) {
            $auditTeams = array_column($permissions->eligibleTeams($actor, PermissionCatalog::READ_AUDIT_TRAIL), 'id', 'id');
            $teamNames = array_intersect_key($directoryTeams, $auditTeams);
            ksort($teamNames, SORT_STRING);
        }
        $teamIds = array_keys($teamNames);
        $type = $user->getMorphClass();
        $actorIdExpression = $user->getConnection()->getDriverName() === 'mysql' ? 'CAST(actor.id AS CHAR)' : 'CAST(actor.id AS TEXT)';
        $history = $user->getConnection()->table('audit_log as audit')
            ->leftJoin('users as actor', fn ($join) => $join->on($user->getConnection()->raw($actorIdExpression), '=', 'audit.causer_id')
                ->where('audit.causer_type', $type))
            ->whereNotNull('audit.created_at')
            ->where('audit.subject_type', $type)->where('audit.subject_id', $user->getKey())
            ->where(function ($query) use ($events, $teamIds, $type): void {
                $query->where(function ($instance) use ($events): void {
                    $instance->whereNull('audit.team_id')->where(function ($records) use ($events): void {
                        $records->where(fn ($real) => $real->where('audit.log_name', AuditLogWriter::LOG_NAME)
                            ->whereIn('audit.event', $events));
                        if (LocalUsersDemo::historyVisible()) {
                            $records->orWhere(fn ($demo) => $demo->where('audit.log_name', LocalUsersDemo::HISTORY_LOG)
                                ->where('audit.event', LocalUsersDemo::HISTORY_EVENT));
                        }
                    });
                });
                if ($teamIds !== []) {
                    $query->orWhere(fn ($team) => $team->whereIn('audit.team_id', $teamIds)
                        ->where('audit.log_name', AuditLogWriter::LOG_NAME)->where('audit.event', self::TEAM_MEMBER_ADDED)
                        ->where('audit.causer_type', $type)->whereNotNull('audit.causer_id'));
                }
            });

        $scope = ['actor' => (string) $actor->getKey(), 'target' => (string) $user->getKey(), 'events' => $events,
            'teams' => hash('sha256', implode(',', $teamIds))];
        if (($token = $request->validated('cursor')) !== null) {
            [$at, $id] = $this->cursor($token, $scope);
            $history->where(fn ($position) => $position->where('audit.created_at', '<', $at)
                ->orWhere(fn ($sameTime) => $sameTime->where('audit.created_at', $at)->where('audit.id', '<', $id)));
        }

        $batch = $history->orderByDesc('audit.created_at')->orderByDesc('audit.id')->limit(self::PAGE_SIZE + 1)
            ->get(['audit.id', 'audit.log_name', 'audit.team_id', 'audit.event', 'audit.attribute_changes', 'audit.properties', 'audit.created_at', 'actor.name as actor_name']);
        $hasMore = $batch->count() > self::PAGE_SIZE;
        $records = $batch->take(self::PAGE_SIZE);
        $last = $records->last();

        return response()->json([
            'data' => $records->map(fn ($record) => $this->project($record, $reviewStatusReason, $reviewSessionReason, $teamNames))->values(),
            'meta' => ['next_cursor' => $hasMore && $last !== null
                ? Crypt::encryptString(json_encode(['v' => 1, 'scope' => $scope, 'at' => $last->created_at, 'id' => (int) $last->id], JSON_THROW_ON_ERROR))
                : null],
        ]);
    }

    private function cursor(string $token, array $scope): array
    {
        try {
            $value = json_decode(Crypt::decryptString($token), true);
            if (($value['v'] ?? null) === 1 && ($value['scope'] ?? null) === $scope
                && is_string($value['at'] ?? null) && preg_match('/\A\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\z/', $value['at']) === 1
                && is_int($value['id'] ?? null) && $value['id'] > 0) {
                return [$value['at'], $value['id']];
            }
        } catch (DecryptException) {
            // No cursor data is returned for invalid or another scope's token.
        }

        throw ValidationException::withMessages(['cursor' => ['Invalid history cursor.']]);
    }

    private function project(object $record, bool $reviewStatusReason, bool $reviewSessionReason, array $teamNames): array
    {
        $properties = json_decode((string) $record->properties, true);
        $demo = $record->log_name === LocalUsersDemo::HISTORY_LOG;
        $entry = [
            'id' => (int) $record->id,
            'actor_name' => $demo ? __('users.demo_history_actor') : $record->actor_name,
            'occurred_at' => Carbon::parse($record->created_at, 'UTC')->format('Y-m-d\TH:i:s\Z'),
        ];

        if ($record->event === self::TEAM_MEMBER_ADDED && ! $demo) {
            return [...$entry, 'event' => self::TEAM_MEMBER_ADDED, 'context' => 'teams',
                'team_name' => $teamNames[(string) $record->team_id],
            ];
        }
        if ($record->event === EndUserSessions::AUDIT_EVENT && ! $demo) {
            $reason = $reviewSessionReason ? EndUserSessions::publishableReason($properties['reason'] ?? null) : null;
            $count = $properties['sessions_ended'] ?? null;

            return [...$entry, 'event' => 'sessions_ended', 'context' => 'security',
                ...($reason !== null ? ['reason_detail' => $reason] : []),
                ...(is_int($count) && $count >= 0 ? ['sessions_ended' => $count] : []),
            ];
        }
        if ($record->event === AssistUserEmailVerification::AUDIT_EVENT && ! $demo) {
            return [...$entry, 'event' => 'verification_requested', 'context' => 'security'];
        }

        $changes = json_decode((string) $record->attribute_changes, true);
        $before = $changes['old']['is_disabled'] ?? null;
        $after = $changes['attributes']['is_disabled'] ?? null;
        $reason = $reviewStatusReason
            ? UserStatusReason::published($properties['reason'] ?? null, $properties['reason_detail'] ?? null)
            : null;

        return [...$entry, 'event' => 'status_changed', 'context' => 'directory', ...($reason ?? []),
            ...(is_bool($before) && is_bool($after) && $before !== $after
                ? ['changes' => [['field' => 'is_disabled', 'before' => $before, 'after' => $after]]] : []),
        ];
    }
}
