<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

trait FreshPermissionSchema
{
    private function migratePermissionSchema(): void
    {
        $connection = DB::connection();
        $disposable = match ($connection->getDriverName()) {
            'sqlite' => $connection->getDatabaseName() === ':memory:',
            'mysql' => $connection->getDatabaseName() === 'admin_qa'
                && (in_array($connection->getConfig('host'), ['127.0.0.1', 'localhost'], true)),
            default => false,
        };

        $this->assertTrue(app()->environment('testing') && $disposable, 'Refusing to reset a non-QA database.');
        $this->artisan('migrate:fresh')->assertSuccessful();
    }
}
