<?php

namespace App\Http\Requests\V1\Users;

use App\Enums\UserStatusReason;
use App\Http\Requests\V1\FactorRecoveryRequest;
use App\Rules\BcryptPasswordInput;
use Illuminate\Validation\Rule;

final class DisableUserSignInFactorRequest extends FactorRecoveryRequest
{
    public function rules(): array
    {
        return [
            'payload' => ['required', 'array:approval_id,password,totp_code,reason,reason_detail'],
            'approval_id' => ['required', 'uuid'],
            'password' => BcryptPasswordInput::rules(),
            'totp_code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/D'],
            'reason' => ['required', Rule::enum(UserStatusReason::class)->only([
                UserStatusReason::AccountRecovery, UserStatusReason::Security, UserStatusReason::Other,
            ])],
            'reason_detail' => ['required', 'string', 'max:'.UserStatusReason::DETAIL_LIMIT,
                'regex:/\A(?:[^\p{Cc}\p{Cf}]|[\t\r\n])+\z/u', 'regex:/\S/u'],
        ];
    }
}
