<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManageTotpEnrollment;
use App\Http\Requests\V1\Account\ManageTotpEnrollmentRequest;
use App\Platform\Auth\TotpContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

final class TotpEnrollmentController
{
    public function store(ManageTotpEnrollmentRequest $request, ManageTotpEnrollment $enrollment): JsonResponse
    {
        return response()->json(['data' => [
            'secret' => $enrollment->begin($request->session(), $request->user(), $request->validated('password')),
            'expires_in' => ManageTotpEnrollment::LIFETIME,
        ]]);
    }

    public function confirm(ManageTotpEnrollmentRequest $request, ManageTotpEnrollment $enrollment): Response
    {
        $enrollment->confirm($request->session(), $request->user(), $request->validated('code'));
        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }

    public function destroy(Request $request, ManageTotpEnrollment $enrollment): Response
    {
        abort_unless(TotpContext::canEnroll($request), 404);
        $enrollment->cancel($request->session());

        return response()->noContent();
    }
}
