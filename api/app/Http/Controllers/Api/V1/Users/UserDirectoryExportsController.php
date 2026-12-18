<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Users\UserDirectory;
use App\Actions\Users\UserExportFiles;
use App\Enums\UserDirectoryExportColumn;
use App\Http\Requests\V1\Users\CreateUserDirectoryExportRequest;
use App\Jobs\Users\PurgeUserDirectoryExport;
use App\Jobs\Users\WriteUserDirectoryExport;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Models\UserDirectoryExport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class UserDirectoryExportsController
{
    public function store(CreateUserDirectoryExportRequest $request, UserDirectory $directory): JsonResponse
    {
        abort_unless(UserExportFiles::configured() && WriteUserDirectoryExport::queueReady(), 503);
        $input = $request->validated();
        $format = $input['format'] ?? 'csv';
        $search = trim($input['q'] ?? '');
        $filters = array_filter([
            'q' => $search === '' ? null : $search,
            'status' => $input['status'] ?? null,
            'role' => $input['role'] ?? null,
            'team_id' => isset($input['team_id']) ? $input['team_id'] : null,
            'sort' => $input['sort'] ?? 'name_asc',
        ], static fn (mixed $value): bool => $value !== null);
        $locale = $input['locale'] ?? 'en';
        $query = [$format, $filters, $locale];
        $columns = $input['columns'] ?? null;
        $legacy = array_column(UserDirectoryExportColumn::LEGACY, 'value');
        if ($columns !== null && $columns !== $legacy) {
            $query[] = $columns;
        }
        // Missing and explicit legacy selections stay idempotent with older queued jobs.
        $queryKey = hash_hmac('sha256', json_encode($query, JSON_THROW_ON_ERROR), (string) config('app.key'));
        $snapshot = $columns === null ? $filters : $filters + ['columns' => $columns];
        $actor = $request->user('web');
        abort_unless($actor instanceof User, 401);

        $export = DB::transaction(function () use ($actor, $directory, $filters, $snapshot, $format, $locale, $queryKey, $request): UserDirectoryExport {
            $current = User::query()->lockForUpdate()->findOrFail($actor->getKey());
            abort_unless(WriteUserDirectoryExport::allowed($current), 403);
            $directory->filtered($filters, $directory->teams($current));
            $existing = UserDirectoryExport::query()->where('user_id', $current->getKey())->where('status', 'queued')
                ->where('query_key', $queryKey)->where('expires_at', '>', now())->first();
            if ($existing !== null) {
                return $existing;
            }
            // Limit distinct queued exports per account while retaining idempotent repeated requests.
            abort_if(UserDirectoryExport::query()->where('user_id', $current->getKey())->where('status', 'queued')
                ->where('expires_at', '>', now())->count() >= 3, 429);

            $export = UserDirectoryExport::query()->create([
                'id' => (string) Str::uuid7(),
                'user_id' => $current->getKey(),
                'format' => $format,
                'status' => 'queued',
                'filters' => $snapshot,
                'locale' => $locale,
                'query_key' => $queryKey,
                'request_id' => TraceApiRequest::requestId($request),
                'expires_at' => now()->addDay(),
            ]);

            // Same database transaction: no accepted request can lose its queue handoff.
            Queue::connection('database')->push(new WriteUserDirectoryExport($export->id), '', 'default');
            Queue::connection('database')->later($export->expires_at, new PurgeUserDirectoryExport($export->id), '', 'default');

            return $export;
        }, 3);

        return response()->json(['data' => $export->resource()], 202);
    }

    public function show(Request $request, UserDirectory $directory, string $export): JsonResponse
    {
        return response()->json(['data' => $this->owned($request, $directory, $export)->resource()]);
    }

    public function download(Request $request, UserDirectory $directory, string $export): StreamedResponse
    {
        $record = $this->owned($request, $directory, $export);
        abort_unless($record->status === 'ready', 409);
        abort_unless(UserExportFiles::configured(), 503);
        abort_unless(UserExportFiles::disk()->exists($record->objectKey()), 410);

        return UserExportFiles::disk()->download($record->objectKey(), $record->filename(), [
            'Content-Type' => $record->contentType(),
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function owned(Request $request, UserDirectory $directory, string $id): UserDirectoryExport
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User && WriteUserDirectoryExport::allowed($actor), 403);
        $record = UserDirectoryExport::query()->where('user_id', $actor->getKey())->findOrFail($id);
        abort_unless($record->expires_at->isFuture(), 410);
        $directory->filteredStoredExport($record->filters, $directory->teams($actor));

        return $record;
    }
}
