<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Actions\Auth\SignInWithPasskey;
use App\Http\Requests\V1\Auth\PasskeySignInRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

final class PasskeySignInController
{
    public function options(Request $request, SignInWithPasskey $signIn): JsonResponse
    {
        return response()->json(['options' => $signIn->options($request)]);
    }

    public function store(PasskeySignInRequest $request, SignInWithPasskey $signIn): Response
    {
        $signIn->complete($request, $request->validated('credential'));

        return response()->noContent();
    }
}
