<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Http\Requests\V1\Users\UserDirectoryFiltersRequest;
use App\Listeners\TraceApiRequest;
use App\Models\Team;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Platform\Auth\Access\TeamPermissions;
use App\Support\SpreadsheetCsv;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ExportTeamUsers
{
    private const MAX_ROWS = 1000;

    public function __invoke(UserDirectoryFiltersRequest $request, TeamPermissions $permissions, ActivityRecorder $history): StreamedResponse
    {
        $team = $request->attributes->get(Team::class);
        abort_unless($team instanceof Team, 404);
        $actor = $request->user();
        abort_unless($actor instanceof User
            && $permissions->allows($actor, $team->id, PermissionCatalog::READ_USERS)
            && $permissions->allows($actor, $team->id, PermissionCatalog::EXPORT_USERS), 403);

        $filters = $request->validated();
        if (isset($filters['status'])) {
            throw ValidationException::withMessages(['status' => __('validation.prohibited', ['attribute' => 'status'])]);
        }

        $users = User::query()
            ->whereHas('teams', fn ($teams) => $teams->active()->whereKey($team->id))
            ->forUserDirectory($filters['q'] ?? '', null)
            ->limit(self::MAX_ROWS + 1)
            ->pluck('name');

        if ($users->count() > self::MAX_ROWS) {
            throw ValidationException::withMessages(['export' => __('users.export_limit', ['limit' => self::MAX_ROWS])]);
        }

        $history->directoryExported($actor, TraceApiRequest::requestId($request), $team->id);
        $filename = 'team-'.$team->id.'-users-'.now('UTC')->format('Ymd\THis\Z').'.csv';

        return response()->streamDownload(static function () use ($users): void {
            $output = fopen('php://output', 'wb');
            if ($output === false) {
                throw new RuntimeException('Unable to open CSV response stream.');
            }

            try {
                SpreadsheetCsv::writeRow($output, ['Name']);
                foreach ($users as $name) {
                    SpreadsheetCsv::writeRow($output, [$name]);
                }
            } finally {
                fclose($output);
            }
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
    }
}
