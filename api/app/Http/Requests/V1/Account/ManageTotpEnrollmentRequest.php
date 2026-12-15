<?php

namespace App\Http\Requests\V1\Account;

use App\Platform\Auth\TotpContext;
use App\Rules\BcryptPassword;
use Illuminate\Foundation\Http\FormRequest;

final class ManageTotpEnrollmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        abort_unless(TotpContext::canEnroll($this), 404);

        return true;
    }

    public function rules(): array
    {
        return $this->routeIs('api.v1.account.totp.start')
            ? ['password' => ['bail', 'required', 'string', new BcryptPassword]]
            : ['code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/']];
    }
}
