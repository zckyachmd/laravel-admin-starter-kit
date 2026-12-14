<?php

namespace App\Http\Controllers\Auth;

use App\Actions\Account\RecoverAdminCredentials;
use App\Http\Requests\Auth\LocalRecoveryRequest;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Http\Response;

class ResetLocalPassword
{
    public function __invoke(LocalRecoveryRequest $request, RecoverAdminCredentials $credentials): Response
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
