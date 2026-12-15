<?php

namespace App\Http\Requests\V1\Auth;

use App\Rules\NewAccountPassword;
use Illuminate\Foundation\Http\FormRequest;

class AcceptMemberInvitationRequest extends FormRequest
{
    public function validationData(): array
    {
        $fields = $this->json()->all();

        return array_replace($fields, ['invitation' => $fields]);
    }

    public function rules(): array
    {
        return [
            'invitation' => ['array:token,password,password_confirmation'],
            'token' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/'],
            'password' => NewAccountPassword::inputRules(confirmed: true),
            'password_confirmation' => NewAccountPassword::inputRules(),
        ];
    }
}
