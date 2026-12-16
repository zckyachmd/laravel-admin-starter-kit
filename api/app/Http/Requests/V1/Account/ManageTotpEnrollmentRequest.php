<?php

namespace App\Http\Requests\V1\Account;

use App\Platform\Auth\TotpContext;
use App\Rules\BcryptPasswordInput;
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
        if ($this->routeIs('api.v1.account.totp.start', 'api.v1.account.totp.disable')) {
            return ['password' => BcryptPasswordInput::rules()];
        }

        return [
            'enrollment_id' => ['required', 'uuid'],
            ...($this->routeIs('api.v1.account.totp.verify')
                ? ['code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/']]
                : ['backup_codes_saved' => ['required', 'boolean:strict', 'accepted']]),
        ];
    }
}
