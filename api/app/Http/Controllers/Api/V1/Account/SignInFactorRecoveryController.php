<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Users\UserFactorRecoveryApprovals;
use App\Http\Requests\V1\Account\ApproveSignInFactorRecoveryRequest;
use App\Models\UserFactorRecoveryRequest;
use App\Platform\Auth\PasskeyContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class SignInFactorRecoveryController
{
    public function index(Request $request): JsonResponse
    {
        abort_unless(config('auth.access.user_factor_recovery_enabled') === true, 503);
        abort_if($request->session()->has('login.id'), 403);
        $rows = UserFactorRecoveryRequest::query()->where('target_id', $request->user()->id)
            ->whereNull('consumed_at')->where('expires_at', '>', now())->orderBy('expires_at')->limit(3)->get();

        return response()->json(['data' => $rows->map(static fn (UserFactorRecoveryRequest $item): array => [
            'id' => $item->id,
            'factor' => $item->factor->value,
            'expires_at' => $item->expires_at->toISOString(),
            'approved' => $item->approved_at !== null,
        ])]);
    }

    public function approveTotp(ApproveSignInFactorRecoveryRequest $request, string $approval, UserFactorRecoveryApprovals $approvals): Response
    {
        $approvals->approveWithTotp($request->user(), $approval, $request->validated('password'), $request->validated('totp_code'));

        return response()->noContent();
    }

    public function passkeyOptions(ApproveSignInFactorRecoveryRequest $request, string $approval, UserFactorRecoveryApprovals $approvals): JsonResponse
    {
        PasskeyContext::applyNativeConfiguration($request);

        return response()->json(['options' => $approvals->passkeyOptions($request->session(), $request->user(), $approval)]);
    }

    public function approvePasskey(ApproveSignInFactorRecoveryRequest $request, string $approval, UserFactorRecoveryApprovals $approvals): Response
    {
        PasskeyContext::applyNativeConfiguration($request);
        $approvals->approveWithPasskey($request->session(), $request->user(), $approval, $request->validated('credential'));

        return response()->noContent();
    }
}
