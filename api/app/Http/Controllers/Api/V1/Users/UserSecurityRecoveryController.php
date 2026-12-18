<?php

namespace App\Http\Controllers\Api\V1\Users;

use App\Actions\Account\AccountEmailAvailability;
use App\Actions\Users\AssistUserEmailVerification;
use App\Actions\Users\DisableUserSignInFactor;
use App\Actions\Users\UserFactorRecoveryApprovals;
use App\Actions\Users\UserSecurityActionReason;
use App\Enums\UserSecurityFactor;
use App\Http\Requests\V1\Users\DisableUserSignInFactorRequest;
use App\Http\Requests\V1\Users\RequestUserFactorRecovery;
use App\Listeners\TraceApiRequest;
use App\Models\User;
use App\Models\UserFactorRecoveryRequest;
use App\Platform\Auth\Access\PermissionCatalog;
use App\Support\PublicIds;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Validator;

final class UserSecurityRecoveryController
{
    public function show(Request $request, string $user, AssistUserEmailVerification $verification, DisableUserSignInFactor $recovery): JsonResponse
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User && ! $request->session()->has('login.id'), 403);

        $mayResend = $actor->can(PermissionCatalog::RESEND_USER_VERIFICATION);
        $mayRecover = $actor->can(PermissionCatalog::RECOVER_USER_SIGN_IN);
        abort_unless($mayResend || $mayRecover, 403);
        $target = User::query()->where('public_id', $user)->firstOrFail();
        $mayDisable = $mayRecover && $recovery->availableFor($actor);

        return response()->json(['data' => [
            'can_resend_verification' => $mayResend && $this->available($request) && $verification->eligible($actor, $target),
            'can_disable_passkeys' => $mayDisable && $recovery->eligible($actor, $target, UserSecurityFactor::Passkeys),
            'can_disable_totp' => $mayDisable && $recovery->eligible($actor, $target, UserSecurityFactor::Totp),
        ]]);
    }

    public function resend(Request $request, string $user, AssistUserEmailVerification $verification): Response
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User && ! $request->session()->has('login.id')
            && $request->isJson() && $request->header('Origin') === config('app.url'), 403);
        abort_unless($this->available($request), 503);
        $payload = $request->json()->all();
        $data = Validator::make(['payload' => $payload] + $payload, [
            'payload' => ['array:reason'],
            'reason' => UserSecurityActionReason::rules(),
        ])->validate();

        $verification->handle($actor->id, PublicIds::userKey($user), TraceApiRequest::requestId($request), $data['reason'] ?? null);

        return response()->noContent();
    }

    public function start(RequestUserFactorRecovery $request, string $user, UserFactorRecoveryApprovals $approvals, DisableUserSignInFactor $recovery): JsonResponse
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User, 403);
        $approval = $approvals->start($actor->id, PublicIds::userKey($user), UserSecurityFactor::from($request->validated('factor')), $recovery,
            TraceApiRequest::requestId($request), $request->validated('reason'));

        return $this->approvalResponse($approval, 202);
    }

    public function status(Request $request, string $user, string $approval, string $factor, UserFactorRecoveryApprovals $approvals, DisableUserSignInFactor $recovery): JsonResponse
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User && ! $request->session()->has('login.id'), 403);

        return $this->approvalResponse($approvals->status($actor, PublicIds::userKey($user), UserSecurityFactor::from($factor), $approval, $recovery), 200);
    }

    private function approvalResponse(UserFactorRecoveryRequest $approval, int $status): JsonResponse
    {
        return response()->json(['data' => [
            'id' => $approval->id,
            'factor' => $approval->factor->value,
            'expires_at' => $approval->expires_at->toISOString(),
            'approved' => $approval->approved_at !== null,
        ]], $status, ['Cache-Control' => 'no-store, private']);
    }

    public function disablePasskeys(DisableUserSignInFactorRequest $request, string $user, DisableUserSignInFactor $recovery): Response
    {
        return $this->disable($request, $user, UserSecurityFactor::Passkeys, $recovery);
    }

    public function disableTotp(DisableUserSignInFactorRequest $request, string $user, DisableUserSignInFactor $recovery): Response
    {
        return $this->disable($request, $user, UserSecurityFactor::Totp, $recovery);
    }

    private function disable(DisableUserSignInFactorRequest $request, string $user, UserSecurityFactor $factor, DisableUserSignInFactor $recovery): Response
    {
        $actor = $request->user('web');
        abort_unless($actor instanceof User, 403);
        $data = $request->validated();
        $recovery->handle($actor->id, PublicIds::userKey($user), $factor, $data['approval_id'], $data['password'], $data['totp_code'],
            TraceApiRequest::requestId($request), $data['reason'], trim($data['reason_detail']));

        return response()->noContent();
    }

    private function available(Request $request): bool
    {
        return AccountEmailAvailability::deliveryMailer($request) !== null && AccountEmailAvailability::queueConnection() !== null;
    }
}
