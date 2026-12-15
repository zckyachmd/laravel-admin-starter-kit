<?php

namespace Tests\Support;

use App\Auth\Access\DefaultPermissionCatalog;
use App\Auth\Access\PermissionCatalogSource;

final class PermissionCatalogFixture implements PermissionCatalogSource
{
    /** @var array{permissions:list<string>,roles:array<string,list<string>>} */
    public array $catalog;

    public function __construct()
    {
        $this->catalog = (new DefaultPermissionCatalog)->definitions();
    }

    public function definitions(): array
    {
        return $this->catalog;
    }

    public function addPermission(string $name): void
    {
        $this->catalog['permissions'][] = $name;
        $this->catalog['roles']['admin'][] = $name;
    }
}
