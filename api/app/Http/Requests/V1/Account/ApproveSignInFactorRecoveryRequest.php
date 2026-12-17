<?php

namespace App\Http\Requests\V1\Account;

use App\Http\Requests\V1\FactorRecoveryRequest;
use App\Rules\BcryptPasswordInput;

final class ApproveSignInFactorRecoveryRequest extends FactorRecoveryRequest
{
    public function rules(): array
    {
        return match ($this->route()?->getName()) {
            'api.v1.account.factor-recovery.approve-totp' => [
                'payload' => ['array:password,totp_code'],
                'password' => BcryptPasswordInput::rules(),
                'totp_code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/D'],
            ],
            'api.v1.account.factor-recovery.approve-passkey' => [
                'payload' => ['array:credential'],
                'credential' => ['required', 'array'],
            ],
            default => ['payload' => ['array', 'max:0']],
        };
    }
}
