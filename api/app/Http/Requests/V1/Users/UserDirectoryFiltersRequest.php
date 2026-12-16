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
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'status' => ['sometimes', 'required', Rule::in(['active', 'disabled'])],
        ];
    }
}
