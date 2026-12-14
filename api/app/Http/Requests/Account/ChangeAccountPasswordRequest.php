<?php

namespace App\Http\Requests\Account;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class ChangeAccountPasswordRequest extends FormRequest
{
    public function validationData(): array
    {
        $contentType = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));

        return ['credentials' => $contentType === 'application/json' ? $this->json()->all() : []];
    }

    public function rules(): array
    {
        return ['credentials' => ['array:current_password,password,password_confirmation']];
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $credentials = $validator->getData()['credentials'];

                foreach (['current_password' => 1, 'password' => 16, 'password_confirmation' => 16] as $field => $minimum) {
                    $value = $credentials[$field] ?? null;

                    if (! is_string($value) || strlen($value) > 72 || str_contains($value, "\0") || mb_strlen($value, 'UTF-8') < $minimum) {
                        $validator->errors()->add($field, __('validation.regex', ['attribute' => str_replace('_', ' ', $field)]));
                    }
                }

                if ($validator->errors()->isEmpty() && $credentials['password'] !== $credentials['password_confirmation']) {
                    $validator->errors()->add('password', __('validation.confirmed', ['attribute' => 'password']));
                }
            },
        ];
    }
}
