<?php

namespace App\Http\Requests\V1\Auth;

use App\Platform\Auth\TotpContext;
use Laravel\Fortify\Http\Requests\TwoFactorLoginRequest;

final class CompleteTotpRequest extends TwoFactorLoginRequest
{
    public function rules(): array
    {
        return [
            'code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/'],
            'recovery_code' => ['prohibited'],
        ];
    }

    public function authorize(): bool
    {
        abort_if($this->user() !== null, 409, __('auth.session_active'));

        $user = TotpContext::pendingAccount($this);
        if ($user === null) {
            TotpContext::clear($this);
            abort(401, __('auth.failed'));
        }

        $this->challengedUser = $user;

        return true;
    }
}
