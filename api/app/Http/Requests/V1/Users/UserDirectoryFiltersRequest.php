<?php

namespace App\Http\Requests\V1\Users;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UserDirectoryFiltersRequest extends FormRequest
{
    public function validationData(): array
    {
        return $this->query();
    }

    public function rules(): array
    {
        return [
            'team_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'sort' => ['sometimes', 'required', Rule::in(['name_asc', 'name_desc'])],

            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'role' => ['sometimes', 'required', Rule::in(['super-admin', 'app-admin', 'admin', 'user'])],
            'status' => ['sometimes', 'required', Rule::in(['active', 'disabled'])],
        ];
    }
}
