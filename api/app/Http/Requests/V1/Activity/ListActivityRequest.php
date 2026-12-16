<?php

namespace App\Http\Requests\V1\Activity;

use Illuminate\Foundation\Http\FormRequest;

final class ListActivityRequest extends FormRequest
{
    /** @return array<string, mixed> */
    public function validationData(): array
    {
        return $this->query();
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'kind' => ['sometimes', 'required', 'string', 'in:all,actions,visits'],
            'cursor' => ['sometimes', 'required', 'string', 'max:1024'],
        ];
    }
}
