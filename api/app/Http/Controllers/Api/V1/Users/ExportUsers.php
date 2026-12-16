<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\UserDirectory;
use App\Http\Requests\V1\Users\ExportUsersRequest;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Platform\Activity\ActivityRecorder;
use App\Platform\Auth\Access\PlatformRoles;
use App\Support\SpreadsheetCsv;
use App\Support\SpreadsheetXlsx;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExportUsers
{
    private const MAX_ROWS = 1000;

    public function __invoke(ExportUsersRequest $request, ActivityRecorder $history, UserDirectory $directory): StreamedResponse|BinaryFileResponse
    {
        $filters = $request->validated();
        /** @var User $actor */
        $actor = $request->user('web');
        $users = $directory->filtered($filters, $directory->teams($actor))
            ->limit(self::MAX_ROWS + 1)
            ->select(['name', 'is_disabled'])
            // Role and account fields must come from the same bounded SELECT.
            ->addSelect(['platform_role' => PlatformRoles::nameForAccountColumn('users.id')])
            ->get();

        if ($users->count() > self::MAX_ROWS) {
            throw ValidationException::withMessages([
                'export' => __('users.export_limit', ['limit' => self::MAX_ROWS]),
            ]);
        }

        $format = $filters['format'] ?? 'csv';
        $filename = 'users-'.now('UTC')->format('Ymd\THis\Z').'.'.$format;
        $rows = (static function () use ($users): \Generator {
            yield ['Name', 'Role', 'Status'];
            foreach ($users as $user) {
                yield [$user->name, $user->getAttribute('platform_role') ?? '', $user->is_disabled ? 'Disabled' : 'Active'];
            }
        })();

        if ($format === 'xlsx') {
            $path = SpreadsheetXlsx::build($rows);
            try {
                $history->directoryExported($actor, TraceApiRequest::requestId($request));

                return response()->download($path, $filename, ['Content-Type' => SpreadsheetXlsx::CONTENT_TYPE])->deleteFileAfterSend();
            } catch (\Throwable $error) {
                unlink($path);

                throw $error;
            }
        }

        $history->directoryExported($actor, TraceApiRequest::requestId($request));

        return response()->streamDownload(static function () use ($rows): void {
            $output = fopen('php://output', 'wb');
            if ($output === false) {
                throw new \RuntimeException('Unable to open CSV response stream.');
            }

            try {
                foreach ($rows as $row) {
                    SpreadsheetCsv::writeRow($output, $row);
                }
            } finally {
                fclose($output);
            }
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}
