<?php

namespace App\Http\Requests\V1\Account;

use App\Rules\BcryptPasswordInput;
use App\Rules\NewAccountPassword;
use Illuminate\Foundation\Http\FormRequest;

class ChangeAccountPasswordRequest extends FormRequest
{
    public function validationData(): array
    {
        $contentType = strtolower(trim(explode(';', $this->header('Content-Type', ''))[0]));
        $credentials = $contentType === 'application/json' ? $this->json()->all() : [];

        // Keep the strict body allowlist and the public error keys for individual fields.
        return array_replace($credentials, ['credentials' => $credentials]);
    }

    public function rules(): array
    {
        return [
            'credentials' => ['array:current_password,password,password_confirmation'],
            'current_password' => BcryptPasswordInput::rules(),
            'password' => NewAccountPassword::inputRules(confirmed: true),
            'password_confirmation' => NewAccountPassword::inputRules(),
        ];
    }
}
