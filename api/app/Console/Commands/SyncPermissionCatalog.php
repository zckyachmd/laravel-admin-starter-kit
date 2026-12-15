<?php

namespace App\Console\Commands;

use App\Auth\Access\SyncPermissionCatalog as CatalogSync;
use DomainException;
use Illuminate\Console\Command;
use Illuminate\Contracts\Console\Isolatable;
use Throwable;

final class SyncPermissionCatalog extends Command implements Isolatable
{
    protected $signature = 'app:sync-permission-catalog {--force : Run this additive sync in production}';

    protected $description = 'Add declared permission names and unassigned role templates without reconciling users';

    protected $isolated = true;

    protected $isolatedExitCode = self::FAILURE;

    public function handle(CatalogSync $sync): int
    {
        if (app()->isProduction() && ! $this->option('force')) {
            $this->error('Production catalog sync requires --force.');

            return self::FAILURE;
        }

        try {
            $changes = $sync->handle();
        } catch (DomainException $exception) {
            $this->error($exception->getMessage());

            return self::FAILURE;
        } catch (Throwable) {
            $this->error('Could not confirm catalog sync. Check the installed catalog before retrying.');

            return self::FAILURE;
        }

        $this->info(sprintf('Permissions added: %d; Admin grants added: %d; templates added: %d. No users were assigned.',
            $changes['permissions_added'], $changes['admin_grants_added'], $changes['templates_added']));

        return self::SUCCESS;
    }
}
