<?php

namespace App\Http\Requests\V1\Portal;

use Illuminate\Foundation\Http\FormRequest;

final class ListPortalActivityRequest extends FormRequest
{
    /** @return array<string, mixed> */
    public function validationData(): array
    {
        return $this->query();
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['kind' => ['sometimes', 'required', 'string', 'in:all,actions,visits']];
    }
}
