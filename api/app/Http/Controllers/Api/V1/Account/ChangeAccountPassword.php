<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ChangePassword;
use App\Http\Controllers\Controller;
use App\Http\Requests\V1\Account\ChangeAccountPasswordRequest;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

class ChangeAccountPassword extends Controller
{
    public function __invoke(ChangeAccountPasswordRequest $request, ChangePassword $changePassword): Response
    {
        $changePassword(
            $request->user('web')->getAuthIdentifier(),
            $request->validated('current_password'),
            $request->validated('password'),
            $request->session()->getId(),
        );

        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
