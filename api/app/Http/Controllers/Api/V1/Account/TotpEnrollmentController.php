<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManageTotpEnrollment;
use App\Http\Requests\V1\Account\ManageTotpEnrollmentRequest;
use App\Platform\Activity\AuditLogWriter;
use App\Platform\Auth\PasskeySignInContext;
use App\Platform\Auth\TotpContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class TotpEnrollmentController
{
    public function store(ManageTotpEnrollmentRequest $request, ManageTotpEnrollment $enrollment): JsonResponse
    {
        return response()->json([
            'data' => $enrollment->begin($request->session(), $request->user(), $request->validated('password')),
        ])->header('Referrer-Policy', 'no-referrer');
    }

    public function verify(ManageTotpEnrollmentRequest $request, ManageTotpEnrollment $enrollment): JsonResponse
    {
        return response()->json(['data' => ['codes' => $enrollment->verify(
            $request->session(), $request->user(), $request->validated('enrollment_id'), $request->validated('code'),
        )]])->header('Referrer-Policy', 'no-referrer');
    }

    public function confirm(ManageTotpEnrollmentRequest $request, ManageTotpEnrollment $enrollment): Response
    {
        $revision = $enrollment->confirm($request->session(), $request->user(), $request->validated('enrollment_id'));
        // The verified authenticator now replaces the passkey sign-in binding.
        $request->session()->forget(PasskeySignInContext::SESSION);
        $request->session()->regenerate(true);
        $request->session()->put(TotpContext::REPLACEMENT_SESSION_REVISION, $revision);

        return response()->noContent();
    }

    public function disable(
        ManageTotpEnrollmentRequest $request,
        ManageTotpEnrollment $enrollment,
        AuditLogWriter $audit,
    ): Response {
        $session = $request->session();
        $revision = $enrollment->disable($session, $request->user(), $request->validated('password'), $audit);
        $session->regenerate(true);
        $session->put(TotpContext::REPLACEMENT_SESSION_REVISION, $revision);

        return response()->noContent();
    }

    public function destroy(Request $request, ManageTotpEnrollment $enrollment): Response
    {
        abort_unless(TotpContext::canEnroll($request), 404);
        $input = $request->validate(['enrollment_id' => ['sometimes', 'required', 'uuid']]);
        $enrollment->cancel($request->session(), $input['enrollment_id'] ?? null);

        return response()->noContent();
    }
}
