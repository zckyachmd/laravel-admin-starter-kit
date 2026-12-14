<?php

namespace App\Http\Controllers\Auth;

use App\Auth\TotpContext;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReadSession extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $user->only(['id', 'name', 'email']);
        if (TotpContext::enrollmentEnabled()) {
            $data['local_totp'] = $user->hasEnabledTwoFactorAuthentication() ? 'enrolled' : (
                $user->two_factor_secret === null ? 'available' : 'unavailable'
            );
        }

        if (TotpContext::canPreviewBackupCodes($request) && $user->hasEnabledTwoFactorAuthentication()) {
            $data['local_totp_backup_codes'] = true;
        }

        return response()->json(['data' => $data]);
    }
}
