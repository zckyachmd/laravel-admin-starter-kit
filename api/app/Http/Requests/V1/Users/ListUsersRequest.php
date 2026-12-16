<?php

namespace App\Http\Requests\V1\Users;

use Illuminate\Validation\Rule;

class ListUsersRequest extends UserDirectoryFiltersRequest
{
    public function rules(): array
    {
        $cursorMode = $this->query('pagination') === 'cursor';

        return [
            ...parent::rules(),
            'pagination' => ['sometimes', 'required', Rule::in(['page', 'cursor'])],
            'page' => ['sometimes', 'required', 'prohibited_if:pagination,cursor', 'integer', 'between:1,10000'],
            'cursor' => ['sometimes', 'required', 'prohibited_unless:pagination,cursor', 'string', 'max:4096'],
            'per_page' => ['sometimes', 'required', 'integer', $cursorMode ? Rule::in([10, 25, 50]) : 'between:1,50'],
        ];
    }
}
