<?php

namespace App\Http\Controllers\Account;

use App\Actions\Account\ManageLocalTotpEnrollment;
use App\Auth\LocalTotp;
use App\Http\Requests\Account\ManageLocalTotpEnrollmentRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

final class LocalTotpEnrollmentController
{
    public function store(ManageLocalTotpEnrollmentRequest $request, ManageLocalTotpEnrollment $enrollment): JsonResponse
    {
        return response()->json(['data' => [
            'secret' => $enrollment->begin($request->session(), $request->user(), $request->validated('password')),
            'expires_in' => ManageLocalTotpEnrollment::LIFETIME,
        ]]);
    }

    public function confirm(ManageLocalTotpEnrollmentRequest $request, ManageLocalTotpEnrollment $enrollment): Response
    {
        $enrollment->confirm($request->session(), $request->user(), $request->validated('code'));
        Auth::guard('web')->logoutCurrentDevice();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }

    public function destroy(Request $request, ManageLocalTotpEnrollment $enrollment): Response
    {
        abort_unless(LocalTotp::enabled(), 404);
        $enrollment->cancel($request->session());

        return response()->noContent();
    }
}
