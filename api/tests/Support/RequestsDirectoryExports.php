<?php

namespace Tests\Support;

use App\Jobs\Users\WriteUserDirectoryExport;
use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

trait RequestsDirectoryExports
{
    protected function requestDirectoryExport(User $user, array $filters = [], array $headers = []): TestResponse
    {
        config(['filesystems.disks.s3.bucket' => 'test-directory-exports']);
        Storage::fake('s3');

        return $this->actingAs($user, 'web')->postJson('/api/v1/users/exports', $filters, $headers + [
            'X-Expected-Account' => (string) $user->id,
        ]);
    }

    protected function runDirectoryExport(string $id): void
    {
        app()->call([(new WriteUserDirectoryExport($id)), 'handle']);
    }
}
