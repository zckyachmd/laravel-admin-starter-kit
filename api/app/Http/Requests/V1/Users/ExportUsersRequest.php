<?php

namespace App\Http\Requests\V1\Users;

use Illuminate\Validation\Rule;

class ExportUsersRequest extends UserDirectoryFiltersRequest
{
    public function rules(): array
    {
        return [...parent::rules(), 'format' => ['sometimes', 'required', Rule::in(['csv', 'xlsx'])]];
    }
}
