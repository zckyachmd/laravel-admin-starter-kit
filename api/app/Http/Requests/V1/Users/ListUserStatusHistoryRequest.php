<?php

namespace App\Http\Requests\V1\Users;

use App\Support\PublicIds;
use Illuminate\Foundation\Http\FormRequest;

class ListUserStatusHistoryRequest extends FormRequest
{
    public function validationData(): array
    {
        return $this->query();
    }

    public function rules(): array
    {
        return [
            'user_id' => ['required', 'string', 'regex:/\A'.PublicIds::PATTERN.'\z/'],
            'page' => ['sometimes', 'required', 'integer', 'between:1,10000'],
        ];
    }
}
