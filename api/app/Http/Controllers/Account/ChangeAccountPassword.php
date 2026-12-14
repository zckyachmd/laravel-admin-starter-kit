<?php

namespace App\Http\Controllers\Account;

use App\Actions\Account\ChangePassword;
use App\Http\Controllers\Controller;
use App\Http\Requests\Account\ChangeAccountPasswordRequest;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

class ChangeAccountPassword extends Controller
{
    public function __invoke(ChangeAccountPasswordRequest $request, ChangePassword $changePassword): Response
    {
        $changePassword(
            $request->user('web')->getAuthIdentifier(),
            $request->validated('credentials.current_password'),
            $request->validated('credentials.password'),
        );

        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
