<?php

namespace App\Http\Requests\V1\Account;

use App\Rules\BcryptPasswordInput;
use Illuminate\Foundation\Http\FormRequest;

final class PasskeyRequest extends FormRequest
{
    public function rules(): array
    {
        return match ($this->route()?->getName()) {
            'api.v1.account.passkeys.enroll.options', 'api.v1.account.passkeys.remove' => ['password' => BcryptPasswordInput::rules()],
            'api.v1.account.passkeys.enroll' => ['credential' => ['required', 'array'], 'name' => ['required', 'string', 'max:64']],
            'api.v1.account.passkeys.verify' => ['credential' => ['required', 'array']],
            default => [],
        };
    }
}
