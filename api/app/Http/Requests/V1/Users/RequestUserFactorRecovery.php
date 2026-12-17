<?php

namespace App\Http\Requests\V1\Users;

use App\Enums\UserSecurityFactor;
use App\Http\Requests\V1\FactorRecoveryRequest;
use Illuminate\Validation\Rule;

final class RequestUserFactorRecovery extends FactorRecoveryRequest
{
    public function rules(): array
    {
        return [
            'payload' => ['array:factor'],
            'factor' => ['required', Rule::enum(UserSecurityFactor::class)],
        ];
    }
}
