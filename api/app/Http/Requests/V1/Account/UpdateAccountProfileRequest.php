<?php

namespace App\Http\Requests\V1\Account;

use Illuminate\Foundation\Http\FormRequest;

class UpdateAccountProfileRequest extends FormRequest
{
    public function validationData(): array
    {
        return ['profile' => $this->isJson() ? $this->json()->all() : []];
    }

    public function rules(): array
    {
        return [
            'profile' => ['array:name'],
            'profile.name' => ['required', 'string', 'min:1', 'max:255'],
        ];
    }
}
