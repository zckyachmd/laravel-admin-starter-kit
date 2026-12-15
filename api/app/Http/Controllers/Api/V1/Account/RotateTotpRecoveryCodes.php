<?php

namespace App\Http\Controllers\Api\V1\Account;

use App\Actions\Account\ManageTotpRecoveryCodes;
use App\Platform\Auth\TotpContext;
use App\Rules\BcryptPassword;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RotateTotpRecoveryCodes
{
    public function __invoke(Request $request, ManageTotpRecoveryCodes $codes): JsonResponse
    {
        abort_unless(TotpContext::canUseBackupCodes($request), 404);

        $body = $request->isJson() ? $request->json()->all() : [];
        $data = Validator::make(array_replace($body, ['payload' => $body]), [
            'payload' => ['array:password,code'],
            'password' => ['bail', 'required', 'string', new BcryptPassword],
            'code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/'],
        ])->validate();

        return response()->json([
            'data' => ['codes' => $codes->rotate($request->user(), $data['password'], $data['code'])],
        ])->header('Referrer-Policy', 'no-referrer');
    }
}
