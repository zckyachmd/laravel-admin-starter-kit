<?php

namespace App\Http\Requests\V1\Account;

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
            'preferences' => ['array:locale,theme,web_push_enabled,timezone'],
            'preferences.locale' => ['required', 'string', 'in:en,id'],
            'preferences.theme' => ['required', 'string', 'in:system,light,dark'],
            'preferences.web_push_enabled' => ['sometimes', 'boolean:strict'],
            'preferences.timezone' => ['sometimes', 'nullable', 'string', 'max:64', 'timezone'],
        ];
    }
}
