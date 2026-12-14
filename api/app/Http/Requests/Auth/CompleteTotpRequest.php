<?php

namespace App\Http\Requests\Auth;

use App\Auth\TotpContext;
use App\Models\User;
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
        abort_unless(TotpContext::enabled(), 404);
        abort_if($this->user() !== null, 409, __('auth.session_active'));

        $pending = $this->session()->get('auth.totp');
        $id = $this->session()->get('login.id');
        $user = $id === null ? null : User::query()->find($id);
        if ($user === null || ! $user->is_admin || $user->is_disabled
            || ! $user->hasEnabledTwoFactorAuthentication()
            || ! is_array($pending) || ! is_int($pending['expires_at'] ?? null)
            || $pending['expires_at'] <= now()->timestamp || ! is_string($pending['fingerprint'] ?? null)
            || ! hash_equals($pending['fingerprint'], TotpContext::fingerprint($user))) {
            TotpContext::clear($this);
            abort(401, __('auth.failed'));
        }

        $this->challengedUser = $user;

        return true;
    }
}
