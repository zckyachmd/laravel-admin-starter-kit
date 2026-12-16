<?php

namespace App\Http\Requests\V1\Users;

use Illuminate\Validation\ValidationException;

class TeamUserFiltersRequest extends UserDirectoryFiltersRequest
{
    public function teamFilters(): array
    {
        $filters = $this->validated();
        // Keep malformed query errors during validation, but reject valid account-status values only after team authorization.
        if (isset($filters['status'])) {
            throw ValidationException::withMessages(['status' => __('validation.prohibited', ['attribute' => 'status'])]);
        }

        return $filters;
    }
}
