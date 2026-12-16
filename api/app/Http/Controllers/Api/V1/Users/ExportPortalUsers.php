<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Http\Requests\V1\Users\PortalUserDirectoryFiltersRequest;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Support\SpreadsheetCsv;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExportPortalUsers
{
    private const MAX_ROWS = 1000;

    public function __invoke(PortalUserDirectoryFiltersRequest $request, ActivityRecorder $history): StreamedResponse
    {
        $filters = $request->validated();
        $users = User::query()
            ->forPortalDirectory($filters['q'] ?? '', $filters['status'] ?? null)
            ->limit(self::MAX_ROWS + 1)
            ->get(['name', 'is_admin', 'is_disabled']);

        if ($users->count() > self::MAX_ROWS) {
            throw ValidationException::withMessages([
                'export' => __('users.export_limit', ['limit' => self::MAX_ROWS]),
            ]);
        }

        /** @var User $actor */
        $actor = $request->user('web');
        $history->directoryExported($actor, TraceApiRequest::requestId(request()));

        $filename = 'users-'.now('UTC')->format('Ymd\THis\Z').'.csv';

        return response()->streamDownload(static function () use ($users): void {
            $output = fopen('php://output', 'wb');
            if ($output === false) {
                throw new \RuntimeException('Unable to open CSV response stream.');
            }

            try {
                SpreadsheetCsv::writeRow($output, ['Name', 'Role', 'Status']);
                foreach ($users as $user) {
                    SpreadsheetCsv::writeRow($output, [
                        $user->name,
                        $user->is_admin ? 'Admin' : 'Member',
                        $user->is_disabled ? 'Disabled' : 'Active',
                    ]);
                }
            } finally {
                fclose($output);
            }
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}
