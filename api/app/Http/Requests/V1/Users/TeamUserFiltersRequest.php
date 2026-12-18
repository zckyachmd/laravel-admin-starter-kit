<?php

namespace App\Http\Requests\V1\Users;

use App\Actions\Teams\TeamRosterQuery;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TeamUserFiltersRequest extends FormRequest
{
    public function validationData(): array
    {
        return $this->query();
    }

    public function rules(): array
    {
        return [
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'status' => ['sometimes', 'required', Rule::in(TeamRosterQuery::STATUSES)],
            'role' => ['sometimes', 'required', Rule::in(TeamRosterQuery::ROLES)],
            'sort' => ['sometimes', 'required', Rule::in(TeamRosterQuery::SORTS)],
        ];
    }

    public function teamFilters(bool $memberMetadata = true): array
    {
        $filters = $this->validated();
        if (! $memberMetadata) {
            foreach (['status', 'role', 'sort'] as $key) {
                if (isset($filters[$key]) && ($key !== 'sort' || ! str_starts_with($filters['sort'], 'name_'))) {
                    throw ValidationException::withMessages([$key => __('validation.prohibited', ['attribute' => $key])]);
                }
            }
        }

        return $filters;
    }
}
