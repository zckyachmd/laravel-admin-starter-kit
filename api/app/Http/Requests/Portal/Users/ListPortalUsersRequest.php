<?php

namespace App\Http\Requests\Portal\Users;

class ListPortalUsersRequest extends PortalUserDirectoryFiltersRequest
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
