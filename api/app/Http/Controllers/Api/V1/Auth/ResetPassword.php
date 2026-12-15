<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\RecoverAdminCredentials;
use App\Http\Requests\V1\Auth\PasswordRecoveryRequest;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Http\Response;

class ResetPassword
{
    public function __invoke(PasswordRecoveryRequest $request, RecoverAdminCredentials $credentials): Response
    {
        $status = $credentials->reset(
            $request->validated('email'),
            $request->validated('token'),
            $request->validated('password'),
        );

        abort_unless($status === PasswordBroker::PASSWORD_RESET, 422, __('passwords.token'));

        return response()->noContent();
    }
}
