<?php

namespace App\Http\Requests\V1\Portal\Access;

use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;

final class WriteRoleAssignmentRequest extends FormRequest
{
    public function validationData(): array
    {
        $fields = $this->isJson() ? $this->json()->all() : [];

        return array_replace($fields, ['assignment' => $fields]);
    }

    public function rules(): array
    {
        return [
            'assignment' => ['array:password,totp_code'],
            'password' => ['bail', 'required', 'string', new BcryptPassword],
            'totp_code' => ['sometimes', 'nullable', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}
