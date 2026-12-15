<?php

namespace App\Http\Requests\V1\Auth;

use App\Http\Middleware\RequireRecoveryContext;
use App\Rules\AccountEmail;
use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\Password;

class PasswordRecoveryRequest extends FormRequest
{
    public function validationData(): array
    {
        $data = $this->json()->all();
        if (is_string($data['email'] ?? null)) {
            $data['email'] = strtolower(trim($data['email']));
        }

        return $data;
    }

    public function rules(): array
    {
        $rules = ['email' => ['bail', 'required', 'string', 'max:'.AccountEmail::MAX_LENGTH, AccountEmail::RFC]];
        if (RequireRecoveryContext::preview()) {
            $rules['email'][] = 'ends_with:@example.test';
        }

        if ($this->routeIs('api.v1.auth.recovery.reset')) {
            $rules += [
                'token' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/'],
                'password' => ['bail', 'required', 'string', new BcryptPassword, Password::defaults(), 'confirmed'],
                'password_confirmation' => ['bail', 'required', 'string', new BcryptPassword, Password::defaults()],
            ];
        }

        return $rules;
    }
}
