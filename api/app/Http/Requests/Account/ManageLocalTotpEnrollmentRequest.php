<?php

namespace App\Http\Requests\Account;

use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;

final class ManageLocalTotpEnrollmentRequest extends FormRequest
{
    public function rules(): array
    {
        return $this->routeIs('api.v1.account.totp.start')
            ? ['password' => ['bail', 'required', 'string', new BcryptPassword]]
            : ['code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/']];
    }
}
