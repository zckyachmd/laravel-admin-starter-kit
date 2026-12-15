<?php

namespace App\Http\Requests\V1\Portal\Access;

use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;

class WriteRoleDefinitionRequest extends FormRequest
{
    public function validationData(): array
    {
        $fields = $this->isJson() ? $this->json()->all() : [];

        return array_replace($fields, ['definition' => $fields]);
    }

    public function rules(): array
    {
        return [
            'definition' => ['array:name,permissions,password,totp_code'],
            'name' => ['bail', 'required', 'string', 'max:64', 'regex:/\A[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*\z/D'],
            'permissions' => ['present', 'array', 'list', 'max:24'],
            'permissions.*' => ['required', 'string', 'max:96', 'distinct'],
            'password' => ['bail', 'required', 'string', new BcryptPassword],
            'totp_code' => ['sometimes', 'nullable', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}
