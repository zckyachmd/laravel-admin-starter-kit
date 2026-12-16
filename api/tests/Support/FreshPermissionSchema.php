<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

trait FreshPermissionSchema
{
    private function migratePermissionSchema(?string $path = null): void
    {
        $connection = DB::connection();
        $disposable = match ($connection->getDriverName()) {
            'sqlite' => $connection->getDatabaseName() === ':memory:',
            'mysql' => $connection->getDatabaseName() === 'admin_qa'
                && in_array($connection->getConfig('host'), ['127.0.0.1', 'localhost'], true),
            'pgsql' => $connection->getDatabaseName() === 'admin_qa'
                && $connection->getConfig('host') === '127.0.0.1'
                && $connection->getConfig('username') === 'qa_admin'
                && filter_var($connection->getConfig('port'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1024, 'max_range' => 65535]]) !== false,
            default => false,
        };

        $this->assertTrue(app()->environment('testing') && $disposable, 'Refusing to reset a non-QA database.');
        $this->artisan('migrate:fresh', $path === null ? [] : ['--path' => $path])->assertSuccessful();
    }
}
