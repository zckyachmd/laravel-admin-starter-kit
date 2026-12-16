<?php

namespace App\Http\Requests\V1\Access;

use App\Rules\BcryptPasswordInput;
use Illuminate\Foundation\Http\FormRequest;

final class WriteTeamRoleAssignmentRequest extends FormRequest
{
    public function validationData(): array
    {
        $fields = $this->isJson() ? $this->json()->all() : [];

        return array_replace($fields, ['assignment' => $fields]);
    }

    public function rules(): array
    {
        return [
            'assignment' => ['array:role_id,assigned,password,totp_code'],
            'role_id' => ['required', 'integer:strict', 'min:1'],
            'assigned' => ['required', 'boolean:strict'],
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['sometimes', 'nullable', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}
