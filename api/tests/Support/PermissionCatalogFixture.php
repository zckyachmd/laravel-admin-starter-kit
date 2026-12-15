<?php

namespace Tests\Support;

use App\Platform\Auth\Access\PermissionCatalog;

final class PermissionCatalogFixture extends PermissionCatalog
{
    /** @var array{permissions:list<string>,roles:array<string,list<string>>} */
    public array $catalog;

    public function __construct()
    {
        $this->catalog = parent::definitions();
    }

    protected function definitions(): array
    {
        return $this->catalog;
    }

    public function addPermission(string $name): void
    {
        $this->catalog['permissions'][] = $name;
        $this->catalog['roles']['admin'][] = $name;
    }
}
