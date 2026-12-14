<?php

namespace App\Http\Requests\Account;

use Illuminate\Foundation\Http\FormRequest;

class UpdateAccountPreferencesRequest extends FormRequest
{
    public function validationData(): array
    {
        return ['preferences' => $this->isJson() ? $this->json()->all() : []];
    }

    public function rules(): array
    {
        return [
            'preferences' => ['array:locale,theme'],
            'preferences.locale' => ['required', 'string', 'in:en,id'],
            'preferences.theme' => ['required', 'string', 'in:system,light,dark'],
        ];
    }
}
