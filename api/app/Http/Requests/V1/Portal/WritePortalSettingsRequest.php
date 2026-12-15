<?php

namespace App\Http\Requests\V1\Portal;

use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;

final class WritePortalSettingsRequest extends FormRequest
{
    public function validationData(): array
    {
        $body = $this->isJson() ? $this->json()->all() : [];

        return array_replace($body, ['body' => $body]);
    }

    public function rules(): array
    {
        return [
            'body' => ['array:settings,password,totp_code'],
            'settings' => ['required', 'array:member_invitations,role_definitions,role_assignments', 'min:1'],
            'settings.*' => ['required', 'boolean:strict'],
            'password' => ['bail', 'required', 'string', new BcryptPassword],
            'totp_code' => ['sometimes', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}
