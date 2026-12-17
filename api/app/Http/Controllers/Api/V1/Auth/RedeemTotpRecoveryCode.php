<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Account\ManageTotpRecoveryCodes;
use App\Platform\Auth\RememberedSession;
use App\Platform\Auth\TotpContext;
use Illuminate\Contracts\Auth\StatefulGuard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\TwoFactorLoginResponse;

final class RedeemTotpRecoveryCode
{
    public function __invoke(Request $request, ManageTotpRecoveryCodes $codes, StatefulGuard $guard): TwoFactorLoginResponse
    {
        abort_unless(TotpContext::canRedeemBackupCode($request), 404);
        abort_if($request->user() !== null, 409, __('auth.session_active'));

        $body = $request->isJson() ? $request->json()->all() : [];
        $data = Validator::make(array_replace($body, ['payload' => $body]), [
            'payload' => ['array:recovery_code'],
            'recovery_code' => ['required', 'string', 'regex:/\A[A-Za-z0-9]{10}-[A-Za-z0-9]{10}\z/'],
        ])->validate();

        $remember = $request->session()->get('auth.totp.remember_session') === true;
        $user = $codes->consume($request->session(), $data['recovery_code']);
        if ($user === null) {
            throw ValidationException::withMessages(['recovery_code' => __('auth.failed')]);
        }

        // Mirror Fortify's session finish only after the code's committed consumption.
        $guard->login($user, false);
        $request->session()->regenerate();
        $request->session()->put(TotpContext::REPLACEMENT_SESSION_REVISION, $user->mfa_revision);
        RememberedSession::commit($request, $remember);

        return app(TwoFactorLoginResponse::class);
    }
}
