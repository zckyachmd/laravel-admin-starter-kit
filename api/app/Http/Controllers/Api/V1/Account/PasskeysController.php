<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManagePasskeys;
use App\Http\Requests\V1\Account\PasskeyRequest;
use App\Platform\Auth\PasskeyContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Laravel\Passkeys\Passkey;

final class PasskeysController
{
    public function index(Request $request): JsonResponse
    {
        PasskeyContext::applyNativeConfiguration($request);
        $keys = $request->user()->passkeys()->latest('id')->limit(10)->get(['id', 'name', 'created_at', 'last_used_at']);

        return response()->json(['data' => $keys->map(static fn (Passkey $key): array => [
            'id' => $key->getKey(),
            'name' => $key->name,
            'created_at' => $key->created_at?->toISOString(),
            'last_used_at' => $key->last_used_at?->toISOString(),
        ])]);
    }

    public function enrollmentOptions(PasskeyRequest $request, ManagePasskeys $passkeys): JsonResponse
    {
        PasskeyContext::applyNativeConfiguration($request);

        return response()->json(['options' => $passkeys->options($request->session(), $request->user(), 'enroll', $request->validated('password'))]);
    }

    public function enroll(PasskeyRequest $request, ManagePasskeys $passkeys): Response
    {
        PasskeyContext::applyNativeConfiguration($request);
        $passkeys->complete($request->session(), $request->user(), 'enroll', $request->validated('credential'), $request->validated('name'));

        return response()->noContent();
    }

    public function verificationOptions(Request $request, ManagePasskeys $passkeys): JsonResponse
    {
        PasskeyContext::applyNativeConfiguration($request);

        return response()->json(['options' => $passkeys->options($request->session(), $request->user(), 'verify')]);
    }

    public function verify(PasskeyRequest $request, ManagePasskeys $passkeys): Response
    {
        PasskeyContext::applyNativeConfiguration($request);
        $passkeys->complete($request->session(), $request->user(), 'verify', $request->validated('credential'));

        return response()->noContent();
    }

    public function destroy(PasskeyRequest $request, ManagePasskeys $passkeys, string $key): Response
    {
        PasskeyContext::applyNativeConfiguration($request);
        $passkeys->remove($request->user(), $key, $request->validated('password'));

        return response()->noContent();
    }
}
