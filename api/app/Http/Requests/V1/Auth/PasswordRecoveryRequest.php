<?php

namespace App\Http\Requests\V1\Auth;

use App\Http\Middleware\RequireRecoveryContext;
use App\Rules\AccountEmail;
use App\Rules\NewAccountPassword;
use Illuminate\Foundation\Http\FormRequest;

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
        $rules = ['email' => AccountEmail::rules(limitFirst: true)];
        if (RequireRecoveryContext::preview()) {
            $rules['email'][] = 'ends_with:@example.test';
        }

        if ($this->routeIs('api.v1.auth.recovery.reset')) {
            $rules += [
                'token' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/'],
                'password' => NewAccountPassword::inputRules(confirmed: true),
                'password_confirmation' => NewAccountPassword::inputRules(),
            ];
        }

        return $rules;
    }
}
