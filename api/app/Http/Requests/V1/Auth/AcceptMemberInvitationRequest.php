<?php

namespace App\Http\Requests\V1\Auth;

use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\Password;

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
            'password' => ['bail', 'required', 'string', new BcryptPassword, Password::defaults(), 'confirmed'],
            'password_confirmation' => ['bail', 'required', 'string', new BcryptPassword, Password::defaults()],
        ];
    }
}
