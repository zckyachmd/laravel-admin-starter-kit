<?php

namespace App\Http\Requests\Admin\Users;

class ListAdminUsersRequest extends AdminUserDirectoryFiltersRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'page' => ['sometimes', 'required', 'integer', 'between:1,10000'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
        ];
    }
}
