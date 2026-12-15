<?php

namespace App\Auth\Access;

interface PermissionCatalogSource
{
    /** @return array{permissions: list<string>, roles: array<string, list<string>>} */
    public function definitions(): array;
}
