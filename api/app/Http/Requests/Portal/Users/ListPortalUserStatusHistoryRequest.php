<?php

namespace App\Http\Requests\Portal\Users;

use Illuminate\Foundation\Http\FormRequest;

class ListPortalUserStatusHistoryRequest extends FormRequest
{
    public function validationData(): array
    {
        return $this->query();
    }

    public function rules(): array
    {
        return [
            'user_id' => ['required', 'integer', 'min:1'],
            'page' => ['sometimes', 'required', 'integer', 'between:1,10000'],
        ];
    }
}
