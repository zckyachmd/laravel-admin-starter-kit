<?php

namespace App\Http\Requests\Account;

use App\Rules\BcryptPassword;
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
            'current_password' => ['bail', 'required', 'string', new BcryptPassword],
            'password' => ['bail', 'required', 'string', 'min:16', new BcryptPassword, 'confirmed'],
            'password_confirmation' => ['bail', 'required', 'string', 'min:16', new BcryptPassword],
        ];
    }
}
