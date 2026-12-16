<?php

namespace App\Http\Requests\V1\Access;

use App\Rules\BcryptPasswordInput;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

class WriteRoleDefinitionRequest extends FormRequest
{
    public function validationData(): array
    {
        $fields = $this->isJson() ? $this->json()->all() : [];

        return array_replace($fields, ['definition' => $fields]);
    }

    public function expectedRevision(): ?int
    {
        if (! $this->isMethod('PATCH')) {
            return null;
        }

        $raw = $this->header('If-Match');
        abort_if($raw === null, 428);
        if (! preg_match('/\A"(0|[1-9][0-9]{0,15})"\z/D', $raw, $matches)
            || (int) $matches[1] > 9007199254740991) {
            throw ValidationException::withMessages(['definition_revision' => __('role-definitions.invalid_revision')]);
        }

        return (int) $matches[1];
    }

    public function rules(): array
    {
        return [
            'definition' => ['array:name,permissions,password,totp_code'],
            'name' => ['bail', 'required', 'string', 'max:64', 'regex:/\A[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*\z/D'],
            'permissions' => ['present', 'array', 'list', 'max:24'],
            'permissions.*' => ['required', 'string', 'max:96', 'distinct'],
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['sometimes', 'nullable', 'string', 'regex:/\A[0-9]{6}\z/D'],
        ];
    }
}
